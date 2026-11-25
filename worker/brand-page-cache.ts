import { deviceFromRequest } from "../app/viewport";

/** Only anonymous HTML is cached. RSC, personalized requests and errors always bypass. */
export function isCacheableBrandRequest(request: Request) {
  const url = new URL(request.url);
  return request.method === "GET" && /^\/brands(?:\/[a-z0-9-]+)?$/.test(url.pathname)
    && !url.search && !request.headers.has("authorization") && !request.headers.has("cookie")
    && !request.headers.has("rsc") && !request.headers.has("next-router-state-tree")
    && request.headers.get("accept")?.includes("text/html");
}

const queries = [
  "SELECT channel_id,status FROM channel_studio_workspaces WHERE organization_id='org_tngo' ORDER BY channel_id",
  "SELECT channel_id,id,slot,asset_id,version,alt_text,status,reviewed_by,reviewed_at FROM channel_artwork_public_versions WHERE organization_id='org_tngo' ORDER BY channel_id,id,version",
  "SELECT id,slug,name,version,verification_status,publishing_status,featured_media_id FROM channels WHERE organization_id='org_tngo' AND channel_type='manufacturer' ORDER BY id",
  "SELECT channel_id,version,status,published_json FROM channel_public_profiles WHERE organization_id='org_tngo' ORDER BY channel_id",
  "SELECT channel_id,version,status,disclosure_text FROM channel_relationship_disclosures WHERE organization_id='org_tngo' ORDER BY channel_id,version",
  "SELECT id,channel_id,archive_asset_id,inclusion_status,release_status,public_approved_at,automatic_publish,automatic_syndication,studio_title,studio_label,sort_order,management_version FROM official_channel_media WHERE organization_id='org_tngo' ORDER BY id",
  "SELECT media_id,version,status FROM official_channel_media_editorial_versions ORDER BY media_id,version",
  "SELECT media_id,version,show_on_channel,video_format FROM official_channel_video_details WHERE organization_id='org_tngo' ORDER BY media_id",
  "SELECT media_id,playback_status,source_kind FROM official_channel_media_playback ORDER BY media_id",
  "SELECT id,status,kind,archive_provider,storage_key,provider_asset_id,video_provider,stream_access_policy FROM media_assets WHERE organization_id='org_tngo' ORDER BY id",
  "SELECT target_media_id,asset_id,rights_confirmed,public_release_confirmed,music_rights_status FROM media_uploads WHERE organization_id='org_tngo' ORDER BY id",
  "SELECT asset_id,status,updated_at FROM media_asset_mux_playback WHERE organization_id='org_tngo' ORDER BY asset_id",
  "SELECT asset_id,width,height,duration_ms,provider_asset_id FROM media_asset_video_metadata WHERE organization_id='org_tngo' ORDER BY asset_id",
  "SELECT id,status,body,image_key,image_width,image_height,image_alt,sort_order FROM brand_flares WHERE organization_id='org_tngo' ORDER BY id",
];

/** Read the authority before cache lookup: publish/withdraw/rights changes immediately invalidate HTML.
 * Old keys are unreachable after the revision changes and expire automatically; no purge credentials.
 */
export async function brandPublicationRevision(db: D1Database) {
  const rows = await db.batch(queries.map(sql => db.prepare(sql)));
  if(rows.some(result=>!result.success)) throw new Error("BRAND_REVISION_UNAVAILABLE");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(rows.map(row=>row.results))));
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function withBrandPageCache(request:Request,db:D1Database,cache:Cache|undefined,build:string,render:()=>Promise<Response>,waitUntil:(promise:Promise<unknown>)=>void) {
  if(!cache || !isCacheableBrandRequest(request))return render();
  let revision:string;
  try{revision=await brandPublicationRevision(db);}catch{return render();}
  const key=new URL(request.url);key.searchParams.set("__brand_revision",revision);key.searchParams.set("__build",build);
  key.searchParams.set("__brand_device", deviceFromRequest(request.headers));
  const cacheRequest=new Request(key);
  const stored=await cache.match(cacheRequest).catch(()=>undefined);
  if(stored){const headers=new Headers(stored.headers);headers.set("cache-control","public, max-age=0, must-revalidate");return new Response(stored.body,{status:stored.status,headers});}
  const response=await render();
  if(response.status!==200||response.headers.has("set-cookie")||!response.headers.get("content-type")?.includes("text/html"))return response;
  const headers=new Headers(response.headers);
  // Browser revalidates; only the version-keyed edge copy has a TTL.
  headers.set("cache-control","public, max-age=0, must-revalidate");
  const result=new Response(response.body,{status:response.status,headers});
  const copy=result.clone();const edgeHeaders=new Headers(copy.headers);edgeHeaders.set("cache-control","public, max-age=3600");
  waitUntil(cache.put(cacheRequest,new Response(copy.body,{status:200,headers:edgeHeaders})).catch(()=>{}));
  return result;
}
