import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import {load,insert} from './helpers/studios-fixture.mjs';

async function fixture(approved=true,{phoneHero=true}={}){
 const raw=new DatabaseSync(':memory:');raw.exec('PRAGMA foreign_keys=ON');
 for(const name of (await readdir('drizzle')).filter(name=>/^\d.*\.sql$/.test(name)).sort()){
  raw.exec(await readFile('drizzle/'+name,'utf8'));
  if(name.startsWith('0000_'))insert(raw,'organizations',{id:'org_tngo',slug:'tngo',name:'TNGO',kind:'platform'});
 }
 class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}async run(){return {meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}}
 const db={prepare:sql=>new Statement(sql),async batch(statements){raw.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());raw.exec('COMMIT');return results;}catch(error){raw.exec('ROLLBACK');throw error;}}};
 const channel={id:'channel_fifth',slug:'fifth-brand',name:'Fifth brand',officialChannelDisclosure:'From Fifth brand official channel.',logo:{compact:'/api/v1/brand-artwork/fifth-brand/logo_on_light',alt:'Official brand mark',surface:'light'},hero:{image:'/api/v1/brand-artwork/fifth-brand/channel_hero'}};
 insert(raw,'channels',{id:channel.id,organization_id:'org_tngo',slug:channel.slug,name:channel.name,channel_type:'manufacturer',verification_status:'verified',publishing_status:'active'});
 insert(raw,'official_channel_media',{id:'film_fifth_fixture',organization_id:'org_tngo',channel_id:channel.id,title:'original.mp4',collection:'Official films',media_kind:'video',source_provider:'google_drive',source_file_id:'fifth-fixture',inclusion_status:'included_private',release_status:'draft_only',automatic_publish:0,automatic_syndication:0});
 if(approved){
  insert(raw,'channel_studio_workspaces',{channel_id:channel.id,organization_id:'org_tngo',status:'active',template_key:'standard_channel_v1',template_version:1,terms_version:'manufacturer_media_terms_v1',created_by:'owner@example.test',updated_by:'owner@example.test',version:1});
  insert(raw,'media_assets',{id:'fifth-hero-asset',organization_id:'org_tngo',kind:'channel_artwork',storage_key:'private/fifth-hero',status:'ready',archive_provider:'r2_owned',mime_type:'image/png',byte_size:16});
  const artwork={channelId:channel.id,id:'fifth-hero',slot:'channel_hero',assetId:'fifth-hero-asset',version:1,alt:'Approved official brand hero',status:'approved',reviewedBy:'owner@example.test',reviewedAt:'2026-10-01T00:00:00Z'};
  insert(raw,'channel_artwork_assets',{id:artwork.id,organization_id:'org_tngo',channel_id:channel.id,slot:artwork.slot,asset_id:artwork.assetId,width:2560,height:1440,alt_text:artwork.alt,status:artwork.status,submitted_by:'owner@example.test',reviewed_by:artwork.reviewedBy,reviewed_at:artwork.reviewedAt,version:1});
  const snapshotArtwork=[artwork];
  for(const [slot,width,height] of [['logo_on_light',1800,600],...(phoneHero?[['channel_hero_mobile',1080,1920]]:[])]){
   const art={...artwork,id:'fifth-'+slot,slot,assetId:'fifth-'+slot+'-asset'};
   insert(raw,'media_assets',{id:art.assetId,organization_id:'org_tngo',kind:'channel_artwork',storage_key:'private/'+slot,status:'ready',archive_provider:'r2_owned',mime_type:'image/png',byte_size:16});
   insert(raw,'channel_artwork_assets',{id:art.id,organization_id:'org_tngo',channel_id:channel.id,slot,asset_id:art.assetId,width,height,alt_text:art.alt,status:'approved',submitted_by:'owner@example.test',reviewed_by:art.reviewedBy,reviewed_at:art.reviewedAt,version:1});snapshotArtwork.push(art);
  }
  const disclosure={channelId:channel.id,id:'fifth-disclosure',version:1,kind:'official_channel_authorship',text:channel.officialChannelDisclosure};
  insert(raw,'channel_relationship_disclosures',{id:disclosure.id,organization_id:'org_tngo',channel_id:channel.id,disclosure_kind:disclosure.kind,disclosure_text:disclosure.text,version:1,status:'active',recorded_by:'owner@example.test',effective_from:'2026-10-01'});
  const version=raw.prepare('SELECT version FROM channels WHERE id=?').get(channel.id).version;
  insert(raw,'channel_public_profiles',{channel_id:channel.id,organization_id:'org_tngo',draft_json:'{}',published_json:JSON.stringify({channelVersion:version,name:channel.name,artwork:snapshotArtwork,disclosures:[disclosure]}),status:'published',version:1,publication_token:'fixture',updated_by:'owner@example.test',published_by:'owner@example.test',published_at:'2026-10-01',created_at:'2026-10-01',updated_at:'2026-10-01'});
 }
 const deps={getD1:()=>db,getVerifiedFoundingBrandChannels:async()=>approved?[channel]:[],apiError:(error,message,status=400)=>Response.json({error,message},{status}),requestId:()=>crypto.randomUUID(),requireStudioOwner:async()=>({organizationId:'org_tngo',actor:'owner@example.test'})};
 Object.assign(deps,await load('lib/domain/manufacturer-channels.ts'));
 Object.assign(deps,await load('lib/domain/founding-brand-media-review.ts',deps));
 Object.assign(deps,await load('lib/server/media-review-channels.ts',deps));
 Object.assign(deps,await load('lib/server/media-review.ts',deps));
 const route=await load('app/api/studio/media-review/[mediaId]/route.ts',deps);
 const patch=body=>route.PATCH(new Request('https://fixture.test',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({expectedVersion:0,curatedTitle:'Approved fifth-brand film',curatedSynopsis:'Approved synopsis',channelSection:'Official films',displayOrder:0,cardArtworkPath:channel.hero.image,status:'approved',...body})}),{params:Promise.resolve({mediaId:'film_fifth_fixture'})});
 return {raw,deps,patch,channel};
}

test('approved fifth brand appears in review and can approve editorial while film stays private',async()=>{
 const f=await fixture();try{
  const payload=await f.deps.loadMediaReviewPayload('org_tngo','film_fifth_fixture');
  const choice=payload.channels.find(c=>c.slug==='fifth-brand');assert.deepEqual(choice.sectionOptions,['Official films']);assert.equal(choice.artworkOptions[0].path,f.channel.hero.image);assert.equal(payload.items.length,1);
  const response=await f.patch({});assert.equal(response.status,200,await response.clone().text());
  const item=(await response.json()).item;assert.equal(item.editorial.status,'approved');assert.equal(item.editorial.curatedTitle,'Approved fifth-brand film');assert.equal(item.release.inclusionStatus,'included_private');assert.equal(item.release.releaseStatus,'draft_only');
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?').get('film_fifth_fixture').n,1);
 }finally{f.raw.close();}
});

test('dynamic media review rejects arbitrary sections and private or another-brand artwork',async()=>{
 const f=await fixture();try{
  for(const [body,error] of [[{channelSection:'Made up section'},'EDITORIAL_SECTION_INVALID'],[{cardArtworkPath:'/private/secret.png'},'EDITORIAL_ARTWORK_INVALID'],[{cardArtworkPath:'/api/v1/brand-artwork/other/channel_hero'},'EDITORIAL_ARTWORK_INVALID']]){
   const response=await f.patch(body);assert.equal(response.status,400);assert.equal((await response.json()).error,error);
  }
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?').get('film_fifth_fixture').n,0);
 }finally{f.raw.close();}
});

test('unapproved new profile never enters editorial review choices or mutation scope',async()=>{
 const f=await fixture(false);try{
  const payload=await f.deps.loadMediaReviewPayload('org_tngo','film_fifth_fixture');assert.equal(payload.items.length,0);assert.ok(!payload.channels.some(c=>c.slug==='fifth-brand'));assert.equal((await f.patch({})).status,404);
 }finally{f.raw.close();}
});

for(const [label,sql] of [
 ['withdrawn profile',"UPDATE channel_public_profiles SET status='withdrawn',version=version+1 WHERE channel_id='channel_fifth'"],
 ['changed channel version',"UPDATE channels SET version=version+1 WHERE id='channel_fifth'"],
 ['revoked artwork approval',"UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE id='fifth-hero'"],
 ['unavailable original artwork',"UPDATE media_assets SET status='processing' WHERE id='fifth-hero-asset'"],
 ['revoked required logo',"UPDATE channel_artwork_assets SET status='hidden',version=version+1 WHERE slot='logo_on_light'"],
 ['inactive authorship',"INSERT INTO channel_relationship_disclosures(id,organization_id,channel_id,disclosure_kind,disclosure_text,version,status,recorded_by,effective_from) SELECT 'fifth-disclosure-v2',organization_id,channel_id,disclosure_kind,disclosure_text,2,'inactive',recorded_by,effective_from FROM channel_relationship_disclosures WHERE id='fifth-disclosure'"],
 ['inactive workspace',"UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id='channel_fifth'"],
])test(`database editorial guard denies ${label} despite stale approved choices`,async()=>{
 const f=await fixture();try{
  f.raw.exec(sql);await assert.rejects(()=>f.patch({}),/editorial (artwork|media)/);
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?').get('film_fifth_fixture').n,0);
 }finally{f.raw.close();}
});

for (const slot of ['channel_hero', 'logo_on_light', 'channel_hero_mobile'])
test(`editorial retains published ${slot} while its replacement draft is reviewed`, async () => {
 const f = await fixture(); try {
  insert(f.raw, 'media_assets', {id:'replacement-art',organization_id:'org_tngo',kind:'channel_artwork',storage_key:'private/replacement',status:'ready',archive_provider:'r2_owned',mime_type:'image/png',byte_size:16});
  f.raw.prepare("UPDATE channel_artwork_assets SET asset_id='replacement-art',status='pending_review',reviewed_by=NULL,reviewed_at=NULL,version=version+1 WHERE slot=?").run(slot);
  const response=await f.patch({}); assert.equal(response.status,200,await response.clone().text());
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM official_channel_media_editorial_versions').get().n,1);
 } finally { f.raw.close(); }
});

test('a brand published without a portrait phone hero can approve its first film editorial', async () => {
 const f = await fixture(true, {phoneHero:false}); try {
  const response=await f.patch({}); assert.equal(response.status,200,await response.clone().text());
  assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM official_channel_media_editorial_versions WHERE media_id=?').get('film_fifth_fixture').n,1);
 } finally { f.raw.close(); }
});
