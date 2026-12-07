import assert from "node:assert/strict";
import test from "node:test";
import { insert, load } from "./helpers/studios-fixture.mjs";
import { publicProfileFixture } from "./helpers/public-profile-fixture.mjs";
const sponsorReadsDomain = await load("lib/domain/sponsor-reads.ts");
test("Business media uses published identity, exact shapes, rights and retained originals", async (t) => {
  const f = await publicProfileFixture(undefined, { channelKind: "business" });
  t.after(f.close);
  const identity = await load("lib/server/channel-identity-review.ts", f.deps);
  await f.save(0, { description: "Reviewed business", officialContactUrl: "", recipients: [] });
  await identity.reviewChannelIdentity(f.channelId, "owner@fixture.test", f.request, {
    expectedVersion: 1,
    action: "verify",
    reason: "Reviewed registration",
    evidenceReference: "fixture:registration",
  });
  for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
  await f.review(1);
  const uid = "a".repeat(32),
    at = new Date().toISOString();
  insert(f.raw, "media_assets", {
    id: "business_asset",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "ready",
    archive_provider: "r2_owned",
    video_provider: "mux",
    provider_asset_id: uid,
    stream_access_policy: "signed_required",
    storage_key: "private/business",
    sha256: "b".repeat(64),
    filename: "business.mp4",
    mime_type: "video/mp4",
    byte_size: 1024,
  });
  insert(f.raw, "official_channel_media", {
    id: "business_film",
    organization_id: "org_tngo",
    channel_id: f.channelId,
    title: "Reviewed film",
    description: "Reviewed label",
    media_kind: "video",
    source_provider: "google_drive",
    source_file_id: "business_original",
    archive_asset_id: "business_asset",
    inclusion_status: "included_public",
    release_status: "public_preview",
    public_approved_at: at,
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  insert(f.raw, "media_uploads", {
    id: "business_upload",
    organization_id: "org_tngo",
    channel_id: f.channelId,
    target_media_id: "business_film",
    asset_id: "business_asset",
    status: "archive_validated",
    rights_confirmed: 1,
    rights_owner: "Rights holder",
    music_rights_status: "owned",
    public_release_confirmed: 1,
    archive_verification_status: "verified",
    archive_verified_at: at,
    archive_etag: "retained-etag",
    storage_key: "private/business",
    filename: "business.mp4",
    mime_type: "video/mp4",
    byte_size: 1024,
  });
  insert(f.raw, "media_processing_jobs", {
    id: "business_job",
    organization_id: "org_tngo",
    asset_id: "business_asset",
    job_type: "adaptive_package",
    provider: "mux",
    status: "ready",
  });
  insert(f.raw, "official_channel_media_playback", {
    media_id: "business_film",
    playback_status: "stream_ready",
    source_kind: "mux",
  });
  insert(f.raw, "media_asset_mux_playback", {
    asset_id: "business_asset",
    organization_id: "org_tngo",
    mux_asset_id: uid,
    playback_id: "p".repeat(32),
    playback_policy: "signed",
    status: "ready",
  });
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "business_asset",
    organization_id: "org_tngo",
    provider_asset_id: uid,
    width: 1920,
    height: 1080,
    duration_ms: 10000,
    verified_at: at,
  });
  const submissions = await load("lib/server/creator-submissions.ts", {
    ...sponsorReadsDomain,
    env: {},
    ...f.deps,
    ...(await load("lib/domain/content-check.ts")),
  });
  const custody = await load("lib/server/creator-media-custody.ts", { ...f.deps, ...submissions });
  const profiles = await load("lib/server/business-public-profiles.ts", {
    ...f.deps,
    ...f.helpers,
  });
  const service = await load("lib/server/public-business-film.ts", {
    ...f.deps,
    ...submissions,
    ...custody,
    ...profiles,
    ...(await load("lib/domain/brand-presentation.ts")),
    muxPlaybackConfigured: () => true,
  });
  const films = await service.getBusinessChannelFilms("new-manufacturer");
  assert.equal(films.films.length, 1);
  assert.equal(films.stories.length, 0);
  assert.match(films.films[0].image, /business-films\/business_film\/thumbnail/);
  assert.ok(await service.getPublicBusinessPlayback("business_film"));
  f.raw.exec("UPDATE media_uploads SET rights_confirmed=0 WHERE id='business_upload'");
  assert.equal(await service.getPublicBusinessPlayback("business_film"), null);
  f.raw.exec(
    "UPDATE media_uploads SET rights_confirmed=1 WHERE id='business_upload'; UPDATE media_asset_video_metadata SET width=1080,height=1920,duration_ms=181000 WHERE asset_id='business_asset'",
  );
  assert.equal((await service.getBusinessChannelFilms("new-manufacturer")).stories.length, 0);
  f.raw.exec(
    "UPDATE media_asset_video_metadata SET duration_ms=180000 WHERE asset_id='business_asset'",
  );
  assert.equal((await service.getBusinessChannelFilms("new-manufacturer")).stories.length, 1);
  f.raw.exec(
    "UPDATE official_channel_media SET inclusion_status='included_private',release_status='draft_only' WHERE id='business_film'",
  );
  assert.equal(await service.getPublicBusinessPlayback("business_film"), null);
  assert.equal(await service.getPublicBusinessPlayback("foreign_media"), null);
});
