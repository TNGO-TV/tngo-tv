import { getD1 } from "../../db";
import { copyAssetToStream, createStreamSourceSignature, secureStreamVideo, streamVideoPlaybackPolicyValid, validStreamUid, type StreamVideo } from "./cloudflare-stream";
import { BrandStudioInputError } from "./brand-studio";
import { requireOriginalReceipt, type OriginalScope } from "./media-originals";
import { planVideoDelivery } from "../domain/video-providers";

function matchesOriginalAsset(video:StreamVideo,assetId:string){
  return validStreamUid(video.uid) && video.creator==="tngo-org_tngo" && video.meta?.tngoAssetId===assetId
    && video.meta?.name==="tngo:"+assetId && Number(video.meta?.tngoAttempt)===1;
}

type Delivery={id:string;original_id:string;organization_id:string;asset_id:string;provider_asset_id:string|null;status:string};
/** Only the existing Cloudflare connection executes. Other provider plans require configuration and acceptance. */
export async function submitOriginalToStream(input:{
  originalId:unknown;scope:OriginalScope;assetId:string;filename:string;byteSize:number;fingerprint?:string;sourceOrigin:string;
}) {
  const receipt=await requireOriginalReceipt(input.originalId,input.scope,{filename:input.filename,byteSize:input.byteSize,fingerprint:input.fingerprint});
  const plan=planVideoDelivery("cloudflare_stream",{originalId:receipt.original_id,organizationId:receipt.organization_id,
    byteSize:receipt.byte_size,checksumAlgorithm:receipt.checksum_algorithm,checksum:receipt.checksum});
  const origin=new URL(input.sourceOrigin);
  if(origin.protocol!=="https:"||origin.username||origin.password||origin.port||!new Set([
    "tngo.tv","tngotv.com","tngo-tv.zenas-capetown.chatgpt.site","tngo-tv-testing.zenas-capetown.chatgpt.site",
  ]).has(origin.hostname))throw new BrandStudioInputError("ORIGINAL_ORIGIN_UNAVAILABLE","This environment has no approved private original source endpoint.",503);
  const db=getD1();
  const existing=await db.prepare("SELECT * FROM media_original_deliveries WHERE asset_id=? AND provider='cloudflare_stream' AND organization_id=?")
    .bind(input.assetId,receipt.organization_id).first<Delivery>();
  if(existing){
    if(existing.original_id!==receipt.original_id)throw new BrandStudioInputError("ORIGINAL_DELIVERY_CONFLICT","This provider reservation belongs to a different original.",409);
    if(existing.status==="accepted"&&existing.provider_asset_id)return {uid:existing.provider_asset_id,assetId:existing.asset_id,originalId:receipt.original_id,replayed:true,plan};
    throw new BrandStudioInputError("ORIGINAL_DELIVERY_UNCONFIRMED","This original already has a saved provider reservation. Inspect that reservation before retrying processing.",503);
  }
  const id=`delivery_${crypto.randomUUID()}`;const now=new Date().toISOString();
  const reserved=await db.prepare(`INSERT OR IGNORE INTO media_original_deliveries(id,original_id,organization_id,asset_id,provider,status,created_at,updated_at)
    VALUES (?,?,?,?,'cloudflare_stream','submitting',?,?)`).bind(id,receipt.original_id,receipt.organization_id,input.assetId,now,now).run();
  if(Number(reserved.meta.changes)!==1)throw new BrandStudioInputError("ORIGINAL_DELIVERY_BUSY","Another request is preparing this original. Retry its saved reservation.",409);
  try {
    const expires=Math.floor(Date.now()/1000)+24*60*60;
    const signature=await createStreamSourceSignature(`original:${receipt.original_id}`,expires);
    const source=new URL(`/api/internal/original-source/${encodeURIComponent(receipt.original_id)}`,origin.origin);
    source.searchParams.set("exp",String(expires));source.searchParams.set("sig",signature);
    const submitted=await copyAssetToStream(input.assetId,source.toString());
    if(!matchesOriginalAsset(submitted,input.assetId))throw new Error("ORIGINAL_PROVIDER_IDENTITY_MISMATCH");
    const video=await secureStreamVideo(submitted);
    if(video.uid!==submitted.uid||!matchesOriginalAsset(video,input.assetId)||!streamVideoPlaybackPolicyValid(video))
      throw new Error("ORIGINAL_PROVIDER_POLICY_MISMATCH");
    const updated=await db.prepare("UPDATE media_original_deliveries SET status='accepted',provider_asset_id=?,updated_at=? WHERE id=? AND status='submitting'")
      .bind(video.uid,new Date().toISOString(),id).run();
    if(Number(updated.meta.changes)!==1)throw new Error("ORIGINAL_DELIVERY_CHANGED");
    return {uid:video.uid,assetId:input.assetId,originalId:receipt.original_id,replayed:false,plan};
  } catch {
    await db.prepare("UPDATE media_original_deliveries SET status='unconfirmed',updated_at=? WHERE id=? AND status='submitting'").bind(new Date().toISOString(),id).run();
    // A timeout might have created a provider asset. Never retry creation or log its signed source URL.
    throw new BrandStudioInputError("ORIGINAL_DELIVERY_UNCONFIRMED","Your original is retained. The provider reservation needs inspection before processing is retried.",503);
  }
}
