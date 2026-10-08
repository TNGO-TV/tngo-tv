import {pageTemplateAcceptanceFixture} from './page-template-acceptance-fixture.mjs';
import {load,insert} from './studios-fixture.mjs';
export async function channelPortalAcceptanceFixture(){
 const f=await pageTemplateAcceptanceFixture(),deps=f.deps;
 Object.assign(deps,await load('lib/server/distribution-readiness.ts',deps),{env:{SOCIAL_DISPATCH_ENABLED:'false'},channelSecretEncryptionConfigured:()=>false,youtubeOauthConfigured:()=>false});
 const routes={
  session:await load('app/api/brand-studio/session/route.ts',deps),
  channel:await load('app/api/brand-studio/channels/[slug]/route.ts',deps),
  social:await load('app/api/brand-studio/channels/[slug]/social-links/route.ts',deps),
  artwork:await load('app/api/brand-studio/channels/[slug]/artwork/route.ts',deps),
 };
 insert(f.raw,'official_channel_media',{id:'creator_processing',organization_id:'org_tngo',channel_id:f.channels.creator,title:'creator_processing.mp4',mime_type:'video/mp4',media_kind:'video',inclusion_status:'included_private',release_status:'draft_only',source_file_id:'synthetic-creator-processing'});
 insert(f.raw,'official_channel_media_playback',{media_id:'creator_processing',playback_status:'stream_processing',source_kind:'cloudflare_stream'});
 f.raw.prepare("UPDATE official_channel_media_playback SET playback_status='stream_processing' WHERE media_id='private_01'").run();
 async function dispatch(req){
  const path=new URL(req.url).pathname;let match,key,params={};
  if(path==='/api/brand-studio/session')key='session';
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)$/))){key='channel';params={slug:match[1]};}
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/(social-links|artwork)$/))){key=match[2]==='artwork'?'artwork':'social';params={slug:match[1]};}
  if(!key)return f.dispatch(req);
  return routes[key][req.method]?routes[key][req.method](req,{params:Promise.resolve(params)}):new Response(null,{status:405});
 }
 return {...f,dispatch};
}
