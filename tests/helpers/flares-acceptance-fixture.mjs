import { releasedFixture } from "./creator-release-fixture.mjs";
import { load, insert } from "./studios-fixture.mjs";

/** Synthetic prerequisite media/identity, actual review/publication services and one migrated SQLite database. */
export async function flaresAcceptanceFixture() {
  const cleanup = [];
  const f = await releasedFixture(
    { after: (fn) => cleanup.push(fn) },
    { custody: "retained", measuredFilm: false },
  );
  const uid = f.raw
    .prepare("SELECT provider_asset_id AS id FROM media_assets WHERE id='film_asset'")
    .get().id;
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "film_asset",
    organization_id: "org_tngo",
    provider_asset_id: uid,
    width: 1080,
    height: 1920,
    duration_ms: 60000,
    verified_at: "2026-10-08T00:00:00Z",
  });
  const brandId = "flares_fixture_brand",
    brandSlug = "flares-fixture-brand";
  insert(f.raw, "channels", {
    id: brandId,
    organization_id: "org_tngo",
    slug: brandSlug,
    name: "Fixture Brand",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
    version: 1,
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: brandId,
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "manufacturer_media_terms_v1",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
    version: 1,
  });
  for (const spec of f.deps.CHANNEL_ARTWORK_SPECS.filter((x) => x.required)) {
    const id = "flares_brand_" + spec.slot;
    insert(f.raw, "media_assets", {
      id,
      organization_id: "org_tngo",
      kind: "channel_artwork",
      storage_key: "private/fixture/" + id,
      status: "ready",
      archive_provider: "r2_owned",
      mime_type: "image/png",
      byte_size: 16,
    });
    insert(f.raw, "channel_artwork_assets", {
      id: id + "_art",
      organization_id: "org_tngo",
      channel_id: brandId,
      slot: spec.slot,
      asset_id: id,
      width: spec.width,
      height: spec.height,
      alt_text: "Synthetic approved artwork",
      status: "approved",
      submitted_by: "owner@fixture.test",
      reviewed_by: "owner@fixture.test",
      reviewed_at: "2026-10-08T00:00:00Z",
      version: 1,
    });
  }
  await f.profiles.saveBrandPublicProfile(
    brandId,
    "owner@fixture.test",
    f.request,
    {
      expectedVersion: 0,
      description: "Synthetic Brand fixture for reviewed discovery.",
      recipients: [{ id: "support", label: "Support", email: "support@brand.example" }],
      officialContactUrl: "https://brand.example/contact",
    },
    "owner",
  );
  await f.profiles.reviewBrandPublicProfile(brandSlug, "owner@fixture.test", f.request, {
    expectedVersion: 1,
    action: "publish",
    officialChannelDisclosure: "Published by Fixture Brand.",
  });
  for (let index = 1; index <= 25; index++) {
    const id = "brand_flare_" + String(index).padStart(3, "0"),
      asset = id + "_asset",
      provider = "b" + index.toString(16).padStart(31, "0");
    insert(f.raw, "media_assets", {
      id: asset,
      organization_id: "org_tngo",
      kind: "video",
      status: "ready",
      archive_provider: "r2_owned",
      storage_key: "private/" + id,
      sha256: "a".repeat(64),
      byte_size: 1024,
      video_provider: "cloudflare_stream",
      provider_asset_id: provider,
      stream_access_policy: "signed_required",
      filename: id + ".mp4",
      mime_type: "video/mp4",
    });
    insert(f.raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: brandId,
      source_file_id: id,
      title: id + ".mp4",
      mime_type: "video/mp4",
      media_kind: "video",
      orientation: "portrait",
      inclusion_status: "included_public",
      release_status: "public_preview",
      public_approved_at: "2026-10-08 00:" + String(index).padStart(2, "0") + ":00",
      archive_asset_id: asset,
      automatic_publish: 0,
      automatic_syndication: 0,
    });
    insert(f.raw, "official_channel_media_playback", {
      media_id: id,
      playback_status: "stream_ready",
      source_kind: "cloudflare_stream",
    });
    insert(f.raw, "media_asset_video_metadata", {
      asset_id: asset,
      organization_id: "org_tngo",
      provider_asset_id: provider,
      width: 1080,
      height: 1920,
      duration_ms: 45000,
      verified_at: "2026-10-08T00:00:00Z",
    });
    insert(f.raw, "media_uploads", {
      id: id + "_upload",
      organization_id: "org_tngo",
      channel_id: brandId,
      target_media_id: id,
      asset_id: asset,
      initiated_by: "editor@fixture.test",
      rights_confirmed: 1,
      public_release_confirmed: 1,
      music_rights_status: "licensed",
      idempotency_key: id,
      storage_key: "private/" + id,
      provider_upload_id: id,
    });
    insert(f.raw, "official_channel_video_details", {
      media_id: id,
      organization_id: "org_tngo",
      channel_id: brandId,
      category: "general",
      video_format: "short_form",
    });
    insert(f.raw, "official_channel_media_editorial_versions", {
      id: id + "_editorial",
      media_id: id,
      version: 1,
      status: "approved",
      channel_section: "Official films",
      approved_by: "owner@fixture.test",
      approved_at: "2026-10-08T00:00:00Z",
      curated_title: "Brand Flare " + index,
      curated_synopsis: "Reviewed synthetic public metadata.",
      card_artwork_path: "/api/v1/brand-artwork/" + brandSlug + "/channel_hero",
    });
  }
  const deps = {
    ...f.deps,
    ...f.profiles,
    ...f.creators,
    ...f.short,
    streamPlaybackConfigured: () => true,
  };
  for (const file of [
    "lib/domain/manufacturer-channels.ts",
    "lib/domain/original-video-selection.ts",
    "lib/domain/founding-brand-media-review.ts",
    "lib/server/founding-brand-channels.ts",
    "lib/server/public-creator-film.ts",
    "lib/server/public-watch-film.ts",
    "lib/server/public-flares.ts",
  ])
    Object.assign(deps, await load(file, deps));
  const controls = { outage: false };
  const route = await load("app/api/v1/short-form-videos/route.ts", {
    ...deps,
    getPublicFlaresPage: (...args) => {
      if (controls.outage) throw new Error("Synthetic provider/database outage");
      return deps.getPublicFlaresPage(...args);
    },
  });
  return { ...f, ...deps, controls, brandSlug, route, close: () => cleanup.forEach((fn) => fn()) };
}
