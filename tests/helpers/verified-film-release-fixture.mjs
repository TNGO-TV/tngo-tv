import { releasedFixture } from "./creator-release-fixture.mjs";

export async function verifiedFilmReleaseFixture(t, options) {
  const f = await releasedFixture(t, options);
  f.raw.exec(`
    INSERT OR REPLACE INTO media_asset_video_metadata
      (asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
    SELECT id, organization_id, provider_asset_id, 1920, 1080, 30000, CURRENT_TIMESTAMP
    FROM media_assets WHERE id='film_asset'
  `);
  return f;
}
