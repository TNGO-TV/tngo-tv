import {pageTemplateAcceptanceFixture} from './page-template-acceptance-fixture.mjs';
import {load,insert} from './studios-fixture.mjs';
export async function channelPortalAcceptanceFixture(){
 const f=await pageTemplateAcceptanceFixture(),deps=f.deps;
 Object.assign(deps,await load('lib/server/distribution-readiness.ts',deps),{env:{SOCIAL_DISPATCH_ENABLED:'false'},channelSecretEncryptionConfigured:()=>false,youtubeOauthConfigured:()=>false});
 Object.assign(deps,await load('lib/server/channel-identity-review.ts',deps),await load('lib/server/channel-social-mutations.ts',deps));
 const artworkObjects=new Map();
 const bucket={
  async head(key){const value=artworkObjects.get(key);return value?{size:value.bytes.byteLength,httpEtag:value.httpEtag,customMetadata:value.customMetadata}:null;},
  async put(key,bytes,options={}){if(options.onlyIf?.etagDoesNotMatch==='*'&&artworkObjects.has(key))return null;const value={bytes:new Uint8Array(bytes).slice(),httpEtag:'"'+await deps.sha256Hex(bytes)+'"',customMetadata:options.customMetadata};artworkObjects.set(key,value);return {size:value.bytes.byteLength,httpEtag:value.httpEtag};},
  async get(key){const value=artworkObjects.get(key);return value?{...value,size:value.bytes.byteLength,body:value.bytes.slice(),arrayBuffer:async()=>value.bytes.slice().buffer}:null;}
 };
 Object.assign(deps,await load('lib/server/retained-image.ts',deps),await load('lib/server/channel-artwork.ts',deps),await load('lib/server/channel-artwork-mutations.ts',deps),{getMediaBucket:()=>bucket});
 const routes={
  session:await load('app/api/brand-studio/session/route.ts',deps),
  channel:await load('app/api/brand-studio/channels/[slug]/route.ts',deps),
  social:await load('app/api/brand-studio/channels/[slug]/social-links/route.ts',deps),
  socialReview:await load('app/api/brand-studio/channels/[slug]/social-links/[linkId]/route.ts',deps),
  publicSocial:await load('app/api/v1/channels/[slug]/social-links/route.ts',deps),
  creatorReview:await load('app/api/studio/creator-public-profiles/[slug]/route.ts',deps),
  businessReview:await load('app/api/studio/business-public-profiles/[slug]/route.ts',deps),
  identityReview:await load('app/api/studio/channel-identities/[slug]/route.ts',deps),
  artwork:await load('app/api/brand-studio/channels/[slug]/artwork/route.ts',deps),
  artworkSlot:await load('app/api/brand-studio/channels/[slug]/artwork/[slot]/route.ts',deps),
 };
 insert(f.raw,'official_channel_media',{id:'creator_processing',organization_id:'org_tngo',channel_id:f.channels.creator,title:'creator_processing.mp4',mime_type:'video/mp4',media_kind:'video',inclusion_status:'included_private',release_status:'draft_only',source_file_id:'synthetic-creator-processing'});
 insert(f.raw,'official_channel_media_playback',{media_id:'creator_processing',playback_status:'stream_processing',source_kind:'cloudflare_stream'});
 f.raw.prepare("UPDATE official_channel_media_playback SET playback_status='stream_processing' WHERE media_id='private_01'").run();
 async function dispatch(req){
  const path=new URL(req.url).pathname;let match,key,params={};
  if(path==='/api/brand-studio/session')key='session';
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)$/))){key='channel';params={slug:match[1]};}
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/(social-links|artwork)$/))){key=match[2]==='artwork'?'artwork':'social';params={slug:match[1]};}
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/social-links\/([^/]+)$/))){key='socialReview';params={slug:match[1],linkId:match[2]};}
  else if((match=path.match(/^\/api\/v1\/channels\/([^/]+)\/social-links$/))){key='publicSocial';params={slug:match[1]};}
  else if((match=path.match(/^\/api\/studio\/(creator|business)-public-profiles\/([^/]+)$/))){key=match[1]+'Review';params={slug:match[2]};}
  else if((match=path.match(/^\/api\/studio\/channel-identities\/([^/]+)$/))){key='identityReview';params={slug:match[1]};}
  else if((match=path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/artwork\/([^/]+)$/))){key='artworkSlot';params={slug:match[1],slot:match[2]};}
  if(!key)return f.dispatch(req);
  return routes[key][req.method]?routes[key][req.method](req,{params:Promise.resolve(params)}):new Response(null,{status:405});
 }
 async function publishTemplate(kind){
  // Approved artwork metadata and identity ingress are synthetic; actual save/review handlers execute.
  if(kind==='brand'){
   const response=await dispatch(f.request('/api/studio/brand-public-profiles/'+f.slug,'POST',{expectedVersion:1,action:'publish',officialChannelDisclosure:'Synthetic approved Brand fixture.'}));
   if(response.status!==200)throw Error('Synthetic Brand publication failed '+await response.text());
   return;
  }
  const channelId=f.channels[kind];
  for(const slot of ['logo_on_light','channel_hero','channel_hero_mobile']){
   const spec=deps.CHANNEL_ARTWORK_SPECS.find(s=>s.slot===slot),assetId=kind+'-asset-'+slot;
   insert(f.raw,'media_assets',{id:assetId,organization_id:'org_tngo',kind:'channel_artwork',storage_key:'synthetic/'+kind+'/'+slot,status:'ready',archive_provider:'r2_owned',mime_type:'image/png',byte_size:16});
   insert(f.raw,'channel_artwork_assets',{id:kind+'-art-'+slot,organization_id:'org_tngo',channel_id:channelId,slot,asset_id:assetId,width:spec.width,height:spec.height,alt_text:'Synthetic '+slot,status:'approved',submitted_by:'editor@fixture.test',reviewed_by:'owner@fixture.test',reviewed_at:'2026-10-08T00:00:00Z',version:1});
  }
  f.setIdentity('editor');
  let response=await dispatch(f.request(f.profilePath(kind),'POST',f.profileDraft(kind,0)));
  if(response.status!==200)throw Error('Synthetic profile save failed '+await response.text());
  f.setIdentity('owner');
  response=await dispatch(f.request('/api/studio/channel-identities/'+f.slugs[kind],'POST',{expectedVersion:1,action:'verify',reason:'Synthetic isolated identity evidence',evidenceReference:'fixture:synthetic-identity:'+kind}));
  if(response.status!==200)throw Error('Synthetic identity review failed '+await response.text());
  response=await dispatch(f.request('/api/studio/'+kind+'-public-profiles/'+f.slugs[kind],'POST',{expectedVersion:1,action:'publish',officialChannelDisclosure:'Synthetic approved '+kind+' fixture.'}));
  if(response.status!==200)throw Error('Synthetic profile publication failed '+await response.text());
 }
 return {...f,dispatch,publishTemplate,artworkObjects,artworkBucket:bucket};
}
