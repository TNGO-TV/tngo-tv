import test from "node:test";
import assert from "node:assert/strict";
import {load,insert} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/helpers/studios-fixture.mjs";
import {releasedFixture} from "/srv/ammosync/workspaces/tngo-next15-integration-20261008/tests/helpers/creator-release-fixture.mjs";
async function fixture(t){
 const f=await releasedFixture(t,{custody:"retained"});
 const provider=f.raw.prepare("SELECT provider_asset_id AS id FROM media_assets WHERE id='film_asset'").get().id;
 insert(f.raw,"media_asset_video_metadata",{asset_id:"film_asset",organization_id:"org_tngo",provider_asset_id:provider,width:1080,height:1920,duration_ms:60000,verified_at:"2026-10-08T00:00:00Z"});
 const deps={...f.deps,...f.creators,...f.short,streamPlaybackConfigured:()=>true};
 Object.assign(deps,await load("lib/server/public-creator-film.ts",deps));
 Object.assign(deps,await load("lib/server/public-flares.ts",{...deps,getPublicBrandShortFormCandidates:async()=>[]}));
 await f.call("publish",{videoFormat:"short_form"});
 return {...f,...deps};
}
test("Flares normalizes actual native date forms and uses an exact nonrepeating SQL cursor",async t=>{
 const f=await fixture(t);
 for(const timestamp of ["2026-10-08 12:34:56","2026-10-08T12:34:56Z","2026-10-08T14:34:56+02:00","2026-10-08T12:34:56.000Z"]){
  f.raw.prepare("UPDATE creator_media_publications SET published_at=?,version=version+1 WHERE media_id='film'").run(timestamp);
  const rows=await f.getPublicCreatorShortFormCandidates(null,null);
  assert.equal(rows[0].publishedAt,"2026-10-08T12:34:56.000Z");
  assert.deepEqual(await f.getPublicCreatorShortFormCandidates(null,{id:"film",publishedAt:rows[0].publishedAt}),[]);
 }
 f.raw.exec("UPDATE creator_media_publications SET published_at='not-a-date',version=version+1 WHERE media_id='film'");
 assert.deepEqual(await f.getPublicCreatorShortFormCandidates(null,null),[]);
});
test("current retained-original delivery revocation suppresses both Flares and signed Creator playback",async t=>{
 const f=await fixture(t);assert.equal((await f.getPublicFlaresPage(null,null)).items.length,1);
 f.raw.exec("UPDATE media_original_deliveries SET status='unconfirmed' WHERE id='fixture_delivery'");
 assert.deepEqual((await f.getPublicFlaresPage(null,null)).items,[]);
 assert.equal(await f.getPublicCreatorPlayback("film"),null);
});
test("changing original upload actor invalidates exact custody rather than retaining public metadata",async t=>{
 const f=await fixture(t);assert.equal((await f.getPublicFlaresPage(null,null)).items.length,1);
 f.raw.exec("UPDATE media_uploads SET initiated_by='other@fixture.test' WHERE id='film_upload'");
 assert.deepEqual((await f.getPublicFlaresPage(null,null)).items,[]);
 assert.equal(await f.getPublicCreatorPlayback("film"),null);
});
