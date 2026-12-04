import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { insert, load } from "./helpers/studios-fixture.mjs";

async function fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
  }
  const channel = raw.prepare("SELECT id,slug,name FROM channels WHERE slug='pof-usa'").get();
  const other = raw.prepare("SELECT id,slug,name FROM channels WHERE slug='hardy-rifles'").get();
  const dependencies = { getD1: () => ({ prepare: (sql) => new Statement(sql) }) };
  for (const file of [
    "lib/server/distribution-readiness.ts",
    "lib/server/short-form-video.ts",
    "lib/server/brand-capabilities.ts",
    "lib/server/brand-video-library.ts",
  ]) {
    Object.assign(dependencies, await load(file, dependencies));
  }
  const route = await load("app/api/brand-studio/channels/[slug]/route.ts", {
    ...dependencies,
    requireBrandChannel: async (_request, slug) =>
      slug === channel.slug
        ? { channel, principal: { organizationId: "org_tngo" } }
        : { response: new Response("Forbidden", { status: 403 }) },
  });
  const publicRoute = await load("app/api/v1/channels/[slug]/official-media/route.ts", {
    ...dependencies,
    getVerifiedBrandChannel: async () => ({
      ...channel,
      officialChannelDisclosure: "Fixture official channel.",
    }),
    streamPlaybackConfigured: () => false,
    isAllowedFoundingBrandArtwork: () => true,
    isExcludedMarketingVideo: () => false,
  });
  const get = (slug = channel.slug) =>
    route.GET(new Request("https://fixture.test/api"), { params: Promise.resolve({ slug }) });
  const media = async () => (await (await get()).json()).media;
  const publicMedia = async () =>
    (
      await (
        await publicRoute.GET(new Request("https://fixture.test/api"), {
          params: Promise.resolve({ slug: channel.slug }),
        })
      ).json()
    ).items;
  const addMedia = (id, target = channel, fields = {}) =>
    insert(raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: target.id,
      title: `${id}.mp4`,
      mime_type: "video/mp4",
      media_kind: "video",
      source_provider: "google_drive",
      source_file_id: id,
      inclusion_status: "included_private",
      release_status: "draft_only",
      ...fields,
    });
  const editorial = (
    id,
    version,
    title,
    status = "draft",
    artwork = "/brands/pof/media/fixture.webp",
  ) =>
    insert(raw, "official_channel_media_editorial_versions", {
      id: `${id}_editorial_${version}`,
      media_id: id,
      version,
      curated_title: title,
      channel_section: "Official films",
      card_artwork_path: artwork,
      status,
      created_by: "owner@fixture.test",
      approved_by: status === "approved" ? "owner@fixture.test" : null,
      approved_at: status === "approved" ? "2026-10-07T00:00:00Z" : null,
    });
  return { raw, channel, other, get, media, publicMedia, addMedia, editorial };
}

test("channel API separates a newer working draft from approved editorial and public projection", async (t) => {
  const f = await fixture(t);
  f.addMedia("revision_film", f.channel, {
    inclusion_status: "included_public",
    release_status: "public_preview",
    public_approved_at: "2026-10-07T00:00:00Z",
  });
  f.editorial("revision_film", 1, "Approved public title", "approved");
  f.editorial("revision_film", 2, "Private working title");
  const before = f.raw
    .prepare("SELECT * FROM official_channel_media WHERE id='revision_film'")
    .get();
  const response = await f.get();
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const [film] = (await response.json()).media;
  assert.equal(film.workingEditorialVersion, 2);
  assert.equal(film.workingEditorialStatus, "draft");
  assert.equal(film.workingEditorialTitle, "Private working title");
  assert.equal(film.publishedEditorialVersion, 1);
  assert.equal(film.publishedEditorialTitle, "Approved public title");
  assert.equal(
    film.title,
    "revision_film.mp4",
    "the immutable source title is not repurposed as a draft",
  );
  assert.equal((await f.publicMedia())[0].title, "Approved public title");
  f.editorial("revision_film", 3, "Next approved public title", "approved");
  f.editorial("revision_film", 4, "Next private working title");
  const [updated] = await f.media();
  assert.equal(updated.workingEditorialVersion, 4);
  assert.equal(updated.publishedEditorialVersion, 3);
  assert.equal((await f.publicMedia())[0].title, "Next approved public title");
  assert.deepEqual(
    f.raw.prepare("SELECT * FROM official_channel_media WHERE id='revision_film'").get(),
    before,
  );
});

test("missing or draft-only editorial never gains an approved version or public release", async (t) => {
  const f = await fixture(t);
  f.addMedia("unedited_film");
  f.addMedia("draft_film");
  f.editorial("draft_film", 1, "Unpublished first draft");
  const films = await f.media();
  const unedited = films.find((film) => film.id === "unedited_film");
  assert.equal(unedited.workingEditorialVersion, 0);
  assert.equal(unedited.workingEditorialStatus, "unedited");
  assert.equal(unedited.workingEditorialTitle, null);
  for (const film of films) {
    assert.equal(film.publishedEditorialVersion, 0);
    assert.equal(film.publishedEditorialTitle, null);
    assert.equal(film.releaseStatus, "draft_only");
    assert.equal(film.publicApprovedAt, null);
    assert.equal(film.archiveStatus, "awaiting_archive");
    assert.equal(film.processingJobId, null);
    assert.equal(film.processingErrorCode, null);
  }
  assert.deepEqual(await f.publicMedia(), []);
});

test("upload custody stays separate from provider processing receipts and channel scope", async (t) => {
  const f = await fixture(t);
  for (const [id, archiveStatus, processingStatus, target] of [
    ["owned_film", "verified", "provider_error", f.channel],
    ["direct_film", "provider_managed", "ready", f.channel],
    ["pending_film", "pending", "processing", f.channel],
    ["other_film", "verified", "provider_error", f.other],
  ]) {
    const assetId = `${id}_asset`;
    insert(f.raw, "media_assets", {
      id: assetId,
      organization_id: "org_tngo",
      kind: "video_master",
      archive_provider: archiveStatus === "provider_managed" ? "cloudflare_stream" : "r2_owned",
      video_provider: "cloudflare_stream",
      status: "processing",
      mime_type: "video/mp4",
    });
    f.addMedia(id, target, { archive_asset_id: assetId });
    insert(f.raw, "media_uploads", {
      id: `${id}_upload`,
      organization_id: "org_tngo",
      channel_id: target.id,
      asset_id: assetId,
      target_media_id: id,
      status: archiveStatus === "verified" ? "archive_validated" : "processing",
      archive_verification_status: archiveStatus,
      provider_upload_id: `${id}_provider`,
      storage_key: `private/${id}`,
      idempotency_key: id,
    });
    insert(f.raw, "media_processing_jobs", {
      id: `${id}_job`,
      organization_id: "org_tngo",
      asset_id: assetId,
      job_type: "adaptive_package",
      provider: "cloudflare_stream",
      status: processingStatus,
      last_error_code: processingStatus === "provider_error" ? "FIXTURE_ENCODING_FAILURE" : null,
    });
  }
  f.editorial(
    "other_film",
    1,
    "Other channel private title",
    "draft",
    "/brands/hardy/media/fixture.webp",
  );
  const films = await f.media();
  assert.equal(films.length, 3);
  assert.ok(!JSON.stringify(films).includes("other_film"));
  assert.ok(!JSON.stringify(films).includes("Other channel private title"));
  for (const [id, archiveStatus, processingStatus] of [
    ["owned_film", "verified", "provider_error"],
    ["direct_film", "provider_managed", "ready"],
    ["pending_film", "pending", "processing"],
  ]) {
    const film = films.find((item) => item.id === id);
    assert.equal(film.archiveStatus, archiveStatus);
    assert.equal(film.processingStatus, processingStatus);
    assert.equal(film.processingJobId, `${id}_job`);
    assert.equal(
      film.processingErrorCode,
      processingStatus === "provider_error" ? "FIXTURE_ENCODING_FAILURE" : null,
    );
  }
  assert.equal((await f.get(f.other.slug)).status, 403);
});

test("channel authorization denies before any media queries", async () => {
  const route = await load("app/api/brand-studio/channels/[slug]/route.ts", {
    requireBrandChannel: async () => ({ response: new Response("Forbidden", { status: 403 }) }),
    getD1: () => {
      throw new Error("No database access is allowed after denial");
    },
  });
  assert.equal(
    (
      await route.GET(new Request("https://fixture.test/api"), {
        params: Promise.resolve({ slug: "unavailable" }),
      })
    ).status,
    403,
  );
});

test("legacy site previews have no public playback endpoint", async (t) => {
  const f = await fixture(t);
  const id = "legacy_site_preview";
  f.addMedia(id, f.channel, {
    inclusion_status: "included_public",
    release_status: "public_preview",
    public_approved_at: "2026-10-07T00:00:00Z",
  });
  insert(f.raw, "official_channel_media_playback", {
    media_id: id,
    source_kind: "public_site_asset",
    playback_status: "public_preview_ready",
    preview_path: "/retired/film.mp4",
  });
  const film = (await f.publicMedia()).find((item) => item.id === id);
  assert.equal(film.playbackStatus, "preparing");
  assert.equal(film.playbackKind, null);
  assert.equal(film.playbackEndpoint, null);
  assert.equal(film.previewPlaybackPath, undefined);
});
