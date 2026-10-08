import assert from "node:assert/strict";
import test from "node:test";
import {fixture} from "./support/creator-submission-fixture.mjs";
import {load,insert} from "./helpers/studios-fixture.mjs";

function creatorCustodyFixture(f,{custody="legacy_r2",originalOverrides={}}={}) {
 const filename="film source.mp4",mime="video/mp4",bytes=1024,stamp="2026-10-08T00:00:00Z";
 f.raw.prepare("UPDATE media_assets SET filename=?,mime_type=?,byte_size=?,storage_key='private/film' WHERE id='film_asset'").run(filename,mime,bytes);
 f.raw.prepare("UPDATE media_uploads SET filename=?,mime_type=?,byte_size=?,initiated_by='brand_editor@fixture.test',archive_etag='legacy-original-etag' WHERE id='film_upload'").run(filename,mime,bytes);
 if(custody==="legacy_r2")return;
 const uid=f.raw.prepare("SELECT provider_asset_id FROM media_assets WHERE id='film_asset'").get().provider_asset_id;
 f.raw.prepare("UPDATE media_assets SET kind='stream_source',archive_provider='cloudflare_stream',storage_key=NULL,sha256=NULL WHERE id='film_asset'").run();
 f.raw.prepare("UPDATE media_uploads SET status='complete',archive_verification_status='provider_managed',archive_etag=NULL,provider_upload_id=? WHERE id='film_upload'").run("stream-tus:"+uid);
 insert(f.raw,"stream_direct_uploads",{id:"fixture_direct",organization_id:"org_tngo",channel_id:f.channel.id,upload_id:"film_upload",asset_id:"film_asset",media_id:"film",provider:"cloudflare_stream",provider_asset_id:uid,upload_url:"https://fixture.invalid/private",upload_length:bytes,reserved_duration_seconds:60,status:"ready"});
 if(custody==="provider_only")return;
 const evidence={scope_kind:"channel",scope_id:f.channel.id,actor:"brand_editor@fixture.test",filename,mime_type:mime,byte_size:bytes,providerAssetId:uid,...originalOverrides};
 const id="original_00000000-0000-4000-8000-000000000001",key="originals/org_tngo/"+id+"/film.mp4";
 insert(f.raw,"media_original_uploads",{id,organization_id:"org_tngo",scope_kind:evidence.scope_kind,scope_id:evidence.scope_id,actor:evidence.actor,idempotency_key:"fixture_original",request_sha256:"c".repeat(64),filename:evidence.filename,mime_type:evidence.mime_type,byte_size:evidence.byte_size,client_fingerprint_sha256:"e".repeat(64),storage_key:key,part_size:8388608,total_parts:1,status:"verified",object_etag:"original-etag",manifest_sha256:"d".repeat(64),verified_at:stamp,expires_at:"2026-10-15T00:00:00Z",created_at:stamp,updated_at:stamp});
 insert(f.raw,"media_original_receipts",{original_id:id,organization_id:"org_tngo",scope_kind:evidence.scope_kind,scope_id:evidence.scope_id,actor:evidence.actor,storage_key:key,object_etag:"original-etag",byte_size:evidence.byte_size,filename:evidence.filename,mime_type:evidence.mime_type,checksum_algorithm:"sha256_part_manifest_v1",checksum:"d".repeat(64),provenance:"authenticated_browser_original",verified_at:stamp});
 insert(f.raw,"media_original_deliveries",{id:"fixture_delivery",original_id:id,organization_id:"org_tngo",asset_id:"film_asset",provider:"cloudflare_stream",status:"accepted",provider_asset_id:evidence.providerAssetId,created_at:stamp,updated_at:stamp});
}

async function releasedFixture(t,options={}) {
 const f=await fixture(t,{channelType:"creator"});
 Object.assign(f.deps,await load("lib/domain/channel-studio.ts"));
 const profiles=await load("lib/server/brand-public-profiles.ts",f.deps);
 const creators=await load("lib/server/creator-public-profiles.ts",profiles);
 f.raw.prepare("UPDATE channels SET verification_status='verified',version=version+1 WHERE id=?").run(f.channel.id);
 const request=new Request("https://fixture.test/release");
 await profiles.saveBrandPublicProfile(f.channel.id,"owner@fixture.test",request,{expectedVersion:0,description:"Reviewed Creator",recipients:[],officialContactUrl:""},"owner","creator");
 for(const spec of f.deps.CHANNEL_ARTWORK_SPECS.filter(s=>s.required)){
  insert(f.raw,"media_assets",{id:"profile_asset_"+spec.slot,organization_id:"org_tngo",kind:"channel_artwork",storage_key:"private/"+spec.slot,status:"ready",archive_provider:"r2_owned",mime_type:"image/png",byte_size:16});
  insert(f.raw,"channel_artwork_assets",{id:"profile_art_"+spec.slot,organization_id:"org_tngo",channel_id:f.channel.id,slot:spec.slot,asset_id:"profile_asset_"+spec.slot,width:spec.width,height:spec.height,alt_text:"Reviewed artwork",status:"approved",submitted_by:"owner@fixture.test",reviewed_by:"owner@fixture.test",reviewed_at:"2026-10-08T00:00:00Z",version:1});
 }
 await profiles.reviewBrandPublicProfile(f.channel.slug,"owner@fixture.test",request,{expectedVersion:1,action:"publish",officialChannelDisclosure:"Published by this Creator."},"creator");
 f.media();
 creatorCustodyFixture(f,options);
 let item=await f.create();
 item=await f.save(item,{title:"Reviewed film",synopsis:"Reviewed public description"});
 item=(await f.patch(item,"submit")).data.item;
 item=(await f.patch(item,"approve",{reviewNote:"Ready for separate release."},{role:"owner"})).data.item;
 Object.assign(f.deps,await load("lib/server/creator-media-custody.ts",f.deps));
 const short=await load("lib/server/short-form-video.ts");
 const publication=await load("lib/server/creator-media-publications.ts",{...f.deps,...creators,...short});
 const call=async(action="publish",change={})=>{
  const state=await publication.getCreatorPublication(item.id);
  return publication.reviewCreatorPublication(item.id,"owner@fixture.test",request,{action,expectedVersion:state.version,expectedSubmissionVersion:state.submissionVersion,expectedReleaseVersion:state.releaseVersion,seriesTitle:"Field notes",videoFormat:"film",...change});
 };
 return {...f,profiles,creators,short,publication,call,item,request};
}
test("Creator approval remains private until explicit exact owner release, and release is versioned/audited",async t=>{
 const f=await releasedFixture(t);
 assert.equal(f.raw.prepare("SELECT inclusion_status FROM official_channel_media WHERE id='film'").get().inclusion_status,"included_private");
 const result=await f.call();
 assert.equal(result.status,"published");assert.equal(result.version,1);
 const publication=f.raw.prepare("SELECT * FROM creator_media_publications WHERE media_id='film'").get();
 assert.equal(publication.submission_revision,f.item.submittedRevision);
 assert.equal(publication.media_release_version,2);
 assert.equal(publication.series_title,"Field notes");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events WHERE action='creator_media.published'").get().n,1);
 await assert.rejects(f.publication.reviewCreatorPublication(f.item.id,"owner@fixture.test",f.request,{action:"publish",expectedVersion:0,expectedSubmissionVersion:f.item.version,expectedReleaseVersion:1}),e=>e.code==="CREATOR_RELEASE_CONFLICT");
 const withdrawn=await f.call("withdraw");
 assert.equal(withdrawn.status,"withdrawn");
 assert.equal(f.raw.prepare("SELECT inclusion_status FROM official_channel_media WHERE id='film'").get().inclusion_status,"included_private");
});
test("Creator release rechecks owner, exact rights, workspace, submission and identity with atomic audit rollback",async t=>{
 for(const mutation of [
  "UPDATE organization_memberships SET status='revoked' WHERE id='fixture_owner'",
  "UPDATE media_uploads SET public_release_confirmed=0 WHERE id='film_upload'",
  "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id='member_creator_channel'",
  "UPDATE creator_submissions SET version=version+1 WHERE media_id='film'",
  "UPDATE channels SET verification_status='pending',version=version+1 WHERE id='member_creator_channel'",
 ]){
  const f=await releasedFixture(t);
  f.beforeBatch(()=>f.raw.exec(mutation));
  await assert.rejects(f.call(),e=>e.code==="CREATOR_RELEASE_CONFLICT");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
  assert.equal(f.raw.prepare("SELECT inclusion_status FROM official_channel_media WHERE id='film'").get().inclusion_status,"included_private");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events WHERE action='creator_media.published'").get().n,0);
 }
});
test("Creator Flares cannot publish without trusted portrait and duration metadata",async t=>{
 const f=await releasedFixture(t);
 await assert.rejects(f.call("publish",{videoFormat:"short_form"}),e=>e.code==="CREATOR_RELEASE_CONFLICT");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
});

test("public Creator films and captions use the released immutable revision while later drafts stay private",async t=>{
 const f=await releasedFixture(t);
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorCaptions("film"),null);
 await f.call();
 const film=await publicData.getPublicCreatorFilm("film");
 assert.equal(film.title,"Reviewed film");assert.equal(film.seriesTitle,"Field notes");assert.equal(film.channelPath,"/creators/member-creator-channel");
 assert.equal(film.playbackEndpoint,"/api/v1/creator-films/film/playback");
 assert.deepEqual((await publicData.getPublicCreatorFilms(f.channel.slug)).map(item=>item.id),["film"]);
 assert.doesNotMatch(JSON.stringify(film),/providerAssetId|fingerprint|storageKey|publicationToken|captionText|actor|fixture.test/);
 const captions=await publicData.getPublicCreatorCaptions("film");
 assert.match(captions,/^WEBVTT/);
 await f.save(f.item,{title:"Never published draft",captionText:"WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nNever published captions."});
 assert.equal((await publicData.getPublicCreatorFilm("film")).title,"Reviewed film");
 assert.equal(await publicData.getPublicCreatorCaptions("film"),captions);
 f.raw.exec("UPDATE media_uploads SET public_release_confirmed=0 WHERE id='film_upload'");
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
 assert.equal(await publicData.getPublicCreatorCaptions("film"),null);
});
test("legacy media release without the exact Creator receipt cannot create a public Creator film",async t=>{
 const f=await releasedFixture(t);
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 f.raw.exec("UPDATE official_channel_media SET inclusion_status='included_public',release_status='public_preview',public_approved_at='2026-10-08',release_version=release_version+1 WHERE id='film'");
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
});
test("profile withdrawal and media release-version change revoke public Creator playback",async t=>{
 for(const mutation of ["profile","release"]){
  const f=await releasedFixture(t);
  const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
  await f.call();assert.ok(await publicData.getPublicCreatorPlayback("film"));
  if(mutation==="profile")await f.profiles.reviewBrandPublicProfile(f.channel.slug,"owner@fixture.test",f.request,{expectedVersion:2,action:"withdraw"},"creator");
  else f.raw.exec("UPDATE official_channel_media SET release_version=release_version+1 WHERE id='film'");
  assert.equal(await publicData.getPublicCreatorFilm("film"),null);
  assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
 }
});
test("missing audit receipt rolls back both Creator publication and media release",async t=>{
 const f=await releasedFixture(t);
 f.raw.exec("CREATE TRIGGER fixture_ignore_publication_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='creator_media.published' BEGIN SELECT RAISE(IGNORE); END");
 await assert.rejects(f.call(),e=>e.code==="CREATOR_RELEASE_CONFLICT");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
 assert.equal(f.raw.prepare("SELECT release_version FROM official_channel_media WHERE id='film'").get().release_version,1);
});
test("Flares need exact current trusted portrait metadata even after publication",async t=>{
 const f=await releasedFixture(t);
 const asset=f.raw.prepare("SELECT provider_asset_id FROM media_assets WHERE id='film_asset'").get();
 insert(f.raw,"media_asset_video_metadata",{asset_id:"film_asset",organization_id:"org_tngo",provider_asset_id:asset.provider_asset_id,width:1080,height:1920,duration_ms:60000,verified_at:"2026-10-08T00:00:00Z"});
 await f.call("publish",{videoFormat:"short_form"});
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 assert.equal((await publicData.getPublicCreatorFilm("film")).shortForm,true);
 assert.equal((await publicData.getPublicCreatorFilm("film")).durationMs,60000);
 f.raw.exec("UPDATE media_asset_video_metadata SET duration_ms=181000 WHERE asset_id='film_asset'");
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
});

test("Creator release HTTP requires same-origin owner authorization before any service action",async()=>{
 const calls=[];
 const route=await load("app/api/studio/creator-submissions/[submissionId]/release/route.ts",{
  requireStudioOwner:async(_request,options)=>{calls.push(options);return {response:new Response(null,{status:403})};},
  getCreatorPublication:async()=>assert.fail("unauthorized read"),reviewCreatorPublication:async()=>assert.fail("unauthorized write"),
 });
 const context={params:Promise.resolve({submissionId:"fixture"})};
 assert.equal((await route.GET(new Request("https://fixture.test"),context)).status,403);
 assert.equal((await route.POST(new Request("https://fixture.test",{method:"POST",body:"{}"}),context)).status,403);
 assert.deepEqual(calls,[undefined,{sameOrigin:true}]);
});

test("provider-only Creator playback stays private and cannot obtain a new public release",async t=>{
 const f=await releasedFixture(t,{custody:"provider_only"});
 assert.equal(f.item.readiness.playbackReady,true,"Existing signed private playback remains available");
 assert.equal(f.item.status,"approved");
 const state=await f.publication.getCreatorPublication(f.item.id);
 assert.equal(state.retainedOriginalReady,false);assert.equal(state.ready,false);
 await assert.rejects(f.call(),e=>e.code==="CREATOR_ORIGINAL_REQUIRED");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM media_original_receipts").get().n,0);
});
test("exact independently retained original is pinned privately and allows Creator publication",async t=>{
 const f=await releasedFixture(t,{custody:"original"});
 await f.call();
 const record=f.raw.prepare("SELECT media_fingerprint FROM creator_media_publications WHERE media_id='film'").get();
 const pinned=JSON.parse(record.media_fingerprint);
 assert.equal(pinned.retainedOriginal.kind,"immutable_original");
 assert.equal(pinned.retainedOriginal.checksumAlgorithm,"sha256_part_manifest_v1");
 assert.equal(pinned.retainedOriginal.checksum,"d".repeat(64));
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 const film=await publicData.getPublicCreatorFilm("film");
 assert.ok(film);assert.ok(await publicData.getPublicCreatorPlayback("film"));
 assert.doesNotMatch(JSON.stringify(film),/originalId|storageKey|objectEtag|checksum|deliveryId|providerAssetId/);
 f.raw.exec("UPDATE media_original_deliveries SET status='unconfirmed' WHERE id='fixture_delivery'");
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
 assert.equal(await publicData.getPublicCreatorCaptions("film"),null);
});
test("Creator original evidence must match exact channel, actor, provider and original file",async t=>{
 for(const originalOverrides of [{scope_id:"different-channel"},{scope_kind:"course"},{actor:"other@fixture.test"},{providerAssetId:"f".repeat(32)},{byte_size:1025},{filename:"another.mp4"},{mime_type:"video/quicktime"}]){
  await t.test(JSON.stringify(originalOverrides),async t=>{
   const f=await releasedFixture(t,{custody:"original",originalOverrides});
   await assert.rejects(f.call(),e=>e.code==="CREATOR_ORIGINAL_REQUIRED");
   assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
  });
 }
});
test("recorded custody is rechecked inside Creator publication transaction",async t=>{
 for(const [custody,mutation] of [
  ["legacy_r2","UPDATE media_uploads SET archive_etag='substituted-object' WHERE id='film_upload'"],
  ["legacy_r2","UPDATE media_uploads SET storage_key='other-object' WHERE id='film_upload'"],
  ["original","UPDATE media_original_deliveries SET status='unconfirmed' WHERE id='fixture_delivery'"],
 ]){
  const f=await releasedFixture(t,{custody});f.beforeBatch(()=>f.raw.exec(mutation));
  await assert.rejects(f.call(),e=>e.code==="CREATOR_RELEASE_CONFLICT");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
  assert.equal(f.raw.prepare("SELECT release_version FROM official_channel_media WHERE id='film'").get().release_version,1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events WHERE action='creator_media.published'").get().n,0);
 }
});
test("legacy retained R2 needs complete evidence and published object substitution revokes visibility",async t=>{
 for(const mutation of [
  "UPDATE media_uploads SET archive_etag=NULL WHERE id='film_upload'",
  "UPDATE media_uploads SET storage_key='different-object' WHERE id='film_upload'",
 ]){
  const f=await releasedFixture(t);f.raw.exec(mutation);
  await assert.rejects(f.call(),e=>e.code==="CREATOR_ORIGINAL_REQUIRED");
 }
 const f=await releasedFixture(t);await f.call();
 assert.equal(JSON.parse(f.raw.prepare("SELECT media_fingerprint FROM creator_media_publications WHERE media_id='film'").get().media_fingerprint).retainedOriginal.kind,"verified_legacy_r2");
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 assert.ok(await publicData.getPublicCreatorFilm("film"));
 f.raw.exec("UPDATE media_uploads SET archive_etag='replacement-object' WHERE id='film_upload'");
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
 assert.equal(await publicData.getPublicCreatorCaptions("film"),null);
});

test("a different valid original receipt cannot replace an already published Creator object",async t=>{
 const f=await releasedFixture(t,{custody:"original"});await f.call();
 const publicData=await load("lib/server/public-creator-film.ts",{...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true});
 assert.ok(await publicData.getPublicCreatorFilm("film"));
 const previous=f.raw.prepare("SELECT * FROM media_original_uploads").get();
 const oldReceipt=f.raw.prepare("SELECT * FROM media_original_receipts").get();
 const delivery=f.raw.prepare("SELECT * FROM media_original_deliveries").get();
 const id="original_00000000-0000-4000-8000-000000000002",storageKey="originals/org_tngo/"+id+"/film.mp4";
 insert(f.raw,"media_original_uploads",{...previous,id,idempotency_key:"replacement-original",storage_key:storageKey,object_etag:"replacement-etag",manifest_sha256:"e".repeat(64)});
 insert(f.raw,"media_original_receipts",{...oldReceipt,original_id:id,storage_key:storageKey,object_etag:"replacement-etag",checksum:"e".repeat(64)});
 f.raw.prepare("DELETE FROM media_original_deliveries WHERE id=?").run(delivery.id);
 insert(f.raw,"media_original_deliveries",{...delivery,id:"replacement-delivery",original_id:id});
 assert.equal(await publicData.getPublicCreatorFilm("film"),null);
 assert.equal(await publicData.getPublicCreatorPlayback("film"),null);
 assert.equal(await publicData.getPublicCreatorCaptions("film"),null);
});

test("Creator release still pins approved media when it changes before custody preflight",async t=>{
 const f=await releasedFixture(t);
 const state=await f.publication.getCreatorPublication(f.item.id);
 const raced=await load("lib/server/creator-media-publications.ts",{...f.deps,...f.creators,...f.short,
  getCreatorPublicationCustody:async(channelId,mediaId)=>{
   f.raw.exec("UPDATE media_uploads SET rights_owner='Unreviewed replacement owner' WHERE id='film_upload'");
   return f.deps.getCreatorPublicationCustody(channelId,mediaId);
  },
 });
 await assert.rejects(raced.reviewCreatorPublication(f.item.id,"owner@fixture.test",f.request,{
  action:"publish",expectedVersion:state.version,expectedSubmissionVersion:state.submissionVersion,expectedReleaseVersion:state.releaseVersion,
 }),e=>e.code==="CREATOR_RELEASE_CONFLICT");
 assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n,0);
 assert.equal(f.raw.prepare("SELECT release_version FROM official_channel_media WHERE id='film'").get().release_version,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events WHERE action='creator_media.published'").get().n,0);
});
