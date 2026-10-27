import { planVideoDelivery, type RetainedOriginalReference } from "../domain/video-providers";
/** Pure, unconnected adapter contract. It performs no network calls and contains no API credentials. */
export function prepareMuxIngest(original:RetainedOriginalReference,assetId:string,sourceUrl:string){
  const plan=planVideoDelivery("mux",original);
  if(!/^asset_[a-f0-9-]{20,80}$/.test(assetId))throw new Error("MEDIA_IDENTITY_INVALID");
  const source=new URL(sourceUrl);
  const expires=Number(source.searchParams.get("exp"));const now=Math.floor(Date.now()/1000);
  if(source.protocol!=="https:"||source.username||source.password||source.port
    ||!["tngo.tv","tngotv.com","tngo-tv.zenas-capetown.chatgpt.site","tngo-tv-testing.zenas-capetown.chatgpt.site","tngo-tv-test.zenas-capetown.workers.dev"].includes(source.hostname)
    ||source.pathname!==`/api/internal/original-source/${original.originalId}`
    ||!Number.isSafeInteger(expires)||expires<=now||expires>now+48*3600
    ||!/^[a-f0-9]{64}$/.test(source.searchParams.get("sig")??"")||!/^\d{10}$/.test(source.searchParams.get("exp")??""))
    throw new Error("PRIVATE_ORIGINAL_SOURCE_REQUIRED");
  return {plan,method:"POST" as const,url:"https://api.mux.com/video/v1/assets",
    body:{inputs:[{url:source.toString()}],playback_policies:["signed"],video_quality:"basic",
      passthrough:JSON.stringify({assetId,originalId:original.originalId}),meta:{external_id:assetId}},
    credentialRequirements:["MUX_TOKEN_ID","MUX_TOKEN_SECRET","MUX_SIGNING_KEY_ID","MUX_SIGNING_PRIVATE_KEY","MUX_WEBHOOK_SECRET"],
    executable:false as const};
}
