import { fixture } from "../support/creator-submission-fixture.mjs";
import { load, insert } from "./studios-fixture.mjs";

export function creatorCustodyFixture(f, { custody = "legacy_r2", originalOverrides = {} } = {}) {
  const filename = "film source.mp4",
    mime = "video/mp4",
    bytes = 1024,
    stamp = "2026-10-08T00:00:00Z";
  f.raw
    .prepare(
      "UPDATE media_assets SET filename=?,mime_type=?,byte_size=?,storage_key='private/film' WHERE id='film_asset'",
    )
    .run(filename, mime, bytes);
  f.raw
    .prepare(
      "UPDATE media_uploads SET filename=?,mime_type=?,byte_size=?,initiated_by='brand_editor@fixture.test',archive_etag='legacy-original-etag' WHERE id='film_upload'",
    )
    .run(filename, mime, bytes);
  if (custody === "legacy_r2") return;
  const uid = f.raw
    .prepare("SELECT provider_asset_id FROM media_assets WHERE id='film_asset'")
    .get().provider_asset_id;
  f.raw
    .prepare(
      "UPDATE media_assets SET kind='stream_source',archive_provider='cloudflare_stream',storage_key=NULL,sha256=NULL WHERE id='film_asset'",
    )
    .run();
  f.raw
    .prepare(
      "UPDATE media_uploads SET status='complete',archive_verification_status='provider_managed',archive_etag=NULL,provider_upload_id=? WHERE id='film_upload'",
    )
    .run("stream-tus:" + uid);
  insert(f.raw, "stream_direct_uploads", {
    id: "fixture_direct",
    organization_id: "org_tngo",
    channel_id: f.channel.id,
    upload_id: "film_upload",
    asset_id: "film_asset",
    media_id: "film",
    provider: "cloudflare_stream",
    provider_asset_id: uid,
    upload_url: "https://fixture.invalid/private",
    upload_length: bytes,
    reserved_duration_seconds: 60,
    status: "ready",
  });
  if (custody === "provider_only") return;
  const evidence = {
    scope_kind: "channel",
    scope_id: f.channel.id,
    actor: "brand_editor@fixture.test",
    filename,
    mime_type: mime,
    byte_size: bytes,
    providerAssetId: uid,
    ...originalOverrides,
  };
  const id = "original_00000000-0000-4000-8000-000000000001",
    key = "originals/org_tngo/" + id + "/film.mp4";
  insert(f.raw, "media_original_uploads", {
    id,
    organization_id: "org_tngo",
    scope_kind: evidence.scope_kind,
    scope_id: evidence.scope_id,
    actor: evidence.actor,
    idempotency_key: "fixture_original",
    request_sha256: "c".repeat(64),
    filename: evidence.filename,
    mime_type: evidence.mime_type,
    byte_size: evidence.byte_size,
    client_fingerprint_sha256: "e".repeat(64),
    storage_key: key,
    part_size: 8388608,
    total_parts: 1,
    status: "verified",
    object_etag: "original-etag",
    manifest_sha256: "d".repeat(64),
    verified_at: stamp,
    expires_at: "2026-10-15T00:00:00Z",
    created_at: stamp,
    updated_at: stamp,
  });
  insert(f.raw, "media_original_receipts", {
    original_id: id,
    organization_id: "org_tngo",
    scope_kind: evidence.scope_kind,
    scope_id: evidence.scope_id,
    actor: evidence.actor,
    storage_key: key,
    object_etag: "original-etag",
    byte_size: evidence.byte_size,
    filename: evidence.filename,
    mime_type: evidence.mime_type,
    checksum_algorithm: "sha256_part_manifest_v1",
    checksum: "d".repeat(64),
    provenance: "authenticated_browser_original",
    verified_at: stamp,
  });
  insert(f.raw, "media_original_deliveries", {
    id: "fixture_delivery",
    original_id: id,
    organization_id: "org_tngo",
    asset_id: "film_asset",
    provider: "cloudflare_stream",
    status: "accepted",
    provider_asset_id: evidence.providerAssetId,
    created_at: stamp,
    updated_at: stamp,
  });
}

export async function releasedFixture(t, options = {}) {
  const f = await fixture(t, { channelType: "creator" });
  Object.assign(f.deps, await load("lib/domain/channel-studio.ts"));
  const profiles = await load("lib/server/brand-public-profiles.ts", f.deps);
  const creators = await load("lib/server/creator-public-profiles.ts", profiles);
  f.raw
    .prepare("UPDATE channels SET verification_status='verified',version=version+1 WHERE id=?")
    .run(f.channel.id);
  const request = new Request("https://fixture.test/release");
  await profiles.saveBrandPublicProfile(
    f.channel.id,
    "owner@fixture.test",
    request,
    { expectedVersion: 0, description: "Reviewed Creator", recipients: [], officialContactUrl: "" },
    "owner",
    "creator",
  );
  for (const spec of f.deps.CHANNEL_ARTWORK_SPECS.filter((s) => s.required)) {
    insert(f.raw, "media_assets", {
      id: "profile_asset_" + spec.slot,
      organization_id: "org_tngo",
      kind: "channel_artwork",
      storage_key: "private/" + spec.slot,
      status: "ready",
      archive_provider: "r2_owned",
      mime_type: "image/png",
      byte_size: 16,
    });
    insert(f.raw, "channel_artwork_assets", {
      id: "profile_art_" + spec.slot,
      organization_id: "org_tngo",
      channel_id: f.channel.id,
      slot: spec.slot,
      asset_id: "profile_asset_" + spec.slot,
      width: spec.width,
      height: spec.height,
      alt_text: "Reviewed artwork",
      status: "approved",
      submitted_by: "owner@fixture.test",
      reviewed_by: "owner@fixture.test",
      reviewed_at: "2026-10-08T00:00:00Z",
      version: 1,
    });
  }
  await profiles.reviewBrandPublicProfile(
    f.channel.slug,
    "owner@fixture.test",
    request,
    {
      expectedVersion: 1,
      action: "publish",
      officialChannelDisclosure: "Published by this Creator.",
    },
    "creator",
  );
  f.media();
  creatorCustodyFixture(f, options);
  if (options.measuredFilm !== false) {
    f.raw.exec(
      "INSERT INTO media_asset_video_metadata (asset_id,organization_id,provider_asset_id,width,height,duration_ms,verified_at) SELECT id,organization_id,provider_asset_id,1920,1080,30000,CURRENT_TIMESTAMP FROM media_assets WHERE id='film_asset'",
    );
  }
  let item = await f.create();
  item = await f.save(item, { title: "Reviewed film", synopsis: "Reviewed public description" });
  item = (await f.patch(item, "submit")).data.item;
  item = (
    await f.patch(item, "approve", { reviewNote: "Ready for separate release." }, { role: "owner" })
  ).data.item;
  Object.assign(f.deps, await load("lib/server/creator-media-custody.ts", f.deps));
  const short = await load("lib/server/short-form-video.ts");
  const publication = await load("lib/server/creator-media-publications.ts", {
    ...f.deps,
    ...creators,
    ...short,
  });
  const call = async (action = "publish", change = {}) => {
    const state = await publication.getCreatorPublication(item.id);
    return publication.reviewCreatorPublication(item.id, "owner@fixture.test", request, {
      action,
      expectedVersion: state.version,
      expectedSubmissionVersion: state.submissionVersion,
      expectedReleaseVersion: state.releaseVersion,
      seriesTitle: "Field notes",
      videoFormat: "film",
      ...change,
    });
  };
  return { ...f, profiles, creators, short, publication, call, item, request };
}
