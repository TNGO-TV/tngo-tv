import {fixture} from "./media-original-fixture.mjs";
function insert(raw,table,data){for(const c of raw.prepare("PRAGMA table_info("+table+")").all())if(c.notnull&&c.dflt_value===null&&!(c.name in data))data[c.name]=c.type.toLowerCase()==="integer"?0:"";raw.prepare("INSERT INTO "+table+" ("+Object.keys(data).join(",")+") VALUES ("+Object.keys(data).map(()=>"?").join(",")+")").run(...Object.values(data));}
export async function legacySourceFixture({data=Buffer.from("legacy verified original bytes")}={}){
 const f=await fixture(),assetId="asset_"+"a".repeat(32),key="masters/org_tngo/retained.mp4";
 insert(f.raw,"channels",{id:"channel_fixture",organization_id:"org_tngo",slug:"fixture",name:"Fixture",channel_type:"manufacturer"});
 insert(f.raw,"media_assets",{id:assetId,organization_id:"org_tngo",kind:"video_master",archive_provider:"r2_owned",storage_key:key,filename:"retained.mp4",mime_type:"video/mp4",byte_size:data.length});
 insert(f.raw,"official_channel_media",{id:"media_fixture",organization_id:"org_tngo",channel_id:"channel_fixture",archive_asset_id:assetId,source_provider:"owner_upload",media_kind:"video",inclusion_status:"included_private",release_status:"draft_only",automatic_publish:0,automatic_syndication:0});
 insert(f.raw,"media_uploads",{id:"upload_fixture",organization_id:"org_tngo",channel_id:"channel_fixture",asset_id:assetId,target_media_id:"media_fixture",storage_key:key,byte_size:data.length,status:"archive_validated",archive_verification_status:"verified",archive_verified_at:"2026-10-08",archive_etag:"fixture-etag",rights_confirmed:1,music_rights_status:"none"});
 insert(f.raw,"media_processing_jobs",{id:"job_fixture",organization_id:"org_tngo",asset_id:assetId,job_type:"adaptive_package",provider:"mux",status:"processing"});
 f.objects.set(key,{key,size:data.length,etag:"fixture-etag",customMetadata:{organization:"org_tngo",asset:assetId},bytes:data});
 const apiError=(code,message,status=400)=>Response.json({code,message},{status}),ranges=await f.load("lib/server/r2-range.ts",{apiError});
 const signer=await f.load("lib/server/media-source-signature.ts",{...(await f.load("lib/server/crypto.ts")),env:{TNGO_MEDIA_SOURCE_SIGNING_SECRET:"test-fixture-only-not-a-real-secret-0000000000"}});
 const route=await f.load("app/api/internal/asset-source/[assetId]/route.ts",{getD1:()=>f.db,getMediaBucket:()=>f.bucket,...signer,...ranges,apiError});
 const expiry=Math.floor(Date.now()/1000)+600,signature=await signer.createMediaSourceSignature("asset:"+assetId,expiry);
 const url="https://tngo.tv/api/internal/asset-source/"+assetId+"?exp="+expiry+"&sig="+signature;
 return {...f,key,assetId,data,get:()=>route.GET(new Request(url),{params:Promise.resolve({assetId})})};
}
