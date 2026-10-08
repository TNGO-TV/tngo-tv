import assert from "node:assert/strict";
import test from "node:test";
import {fixture} from "./support/creator-submission-fixture.mjs";
import {load,insert} from "./helpers/studios-fixture.mjs";
async function releasedFixture(t) {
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
 let item=await f.create();
 item=await f.save(item,{title:"Reviewed film",synopsis:"Reviewed public description"});
 item=(await f.patch(item,"submit")).data.item;
 item=(await f.patch(item,"approve",{reviewNote:"Ready for separate release."},{role:"owner"})).data.item;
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
