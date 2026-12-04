import assert from "node:assert/strict";
import test from "node:test";
import { insert, load, studiosFixture } from "./helpers/studios-fixture.mjs";
test("new public films receive an approved editorial projection and visible channel selection", async (t) => {
  const f = await studiosFixture();
  t.after(() => f.close());
  const channel = f.raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  channel.channelType = "manufacturer";
  const errors = await load("lib/server/brand-studio.ts", f.deps);
  const { studioPublicationStatements } = await load(
    "lib/server/studio-publication-projection.ts",
    {
      ...errors,
      getVerifiedBrandChannel: async () => ({
        hero: { image: "/brands/pof/media/real-approved-art.webp" },
      }),
    },
  );
  insert(f.raw, "media_assets", {
    id: "projection_asset",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "ready",
    filename: "film.mp4",
    mime_type: "video/mp4",
  });
  insert(f.raw, "official_channel_media", {
    id: "projection_media",
    organization_id: "org_tngo",
    channel_id: channel.id,
    media_kind: "video",
    source_provider: "tngo_portal",
    source_file_id: "projection-original",
    source_path: "tngo://private-ingest/projection",
    title: "Upload title",
    description: "Upload label",
    mime_type: "video/mp4",
    inclusion_status: "included_private",
    release_status: "draft_only",
    automatic_publish: 0,
    automatic_syndication: 0,
  });
  f.raw
    .prepare(
      "UPDATE official_channel_media SET archive_asset_id='projection_asset' WHERE id='projection_media'",
    )
    .run();
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "projection_asset",
    organization_id: "org_tngo",
    provider_asset_id: "provider",
    width: 1920,
    height: 1080,
    duration_ms: 30000,
    verified_at: "2026-10-27",
  });
  const at = "2026-10-27T00:00:00Z";
  const statements = await studioPublicationStatements(
    f.db,
    channel,
    "projection_media",
    f.auth.actor,
    at,
  );
  await f.db.batch([
    f.db
      .prepare(
        "UPDATE official_channel_media SET inclusion_status='included_public',release_status='public_preview',public_approved_at=? WHERE id='projection_media'",
      )
      .bind(at),
    ...statements,
  ]);
  assert.equal(
    f.raw
      .prepare(
        "SELECT curated_title FROM official_channel_media_editorial_versions WHERE media_id='projection_media' AND status='approved'",
      )
      .get().curated_title,
    "Upload title",
  );
  const details = f.raw
    .prepare(
      "SELECT show_on_channel,video_format FROM official_channel_video_details WHERE media_id='projection_media'",
    )
    .get();
  assert.equal(details.show_on_channel, 1);
  assert.equal(details.video_format, "standard");
  const replay = await studioPublicationStatements(
    f.db,
    channel,
    "projection_media",
    f.auth.actor,
    at,
  );
  await f.db.batch(replay);
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM official_channel_media_editorial_versions WHERE media_id='projection_media'",
      )
      .get().n,
    1,
  );
});
