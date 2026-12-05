import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`
    CREATE TABLE channels (id TEXT PRIMARY KEY, organization_id TEXT, trusted_publisher INTEGER);
    INSERT INTO channels VALUES ('channel_brand','org_tngo',1);
    CREATE TABLE studio_media_reviews (media_id TEXT PRIMARY KEY, organization_id TEXT, channel_id TEXT, asset_id TEXT, upload_version INTEGER,status TEXT);
    CREATE TABLE studio_media_mail (id TEXT PRIMARY KEY,media_id TEXT,organization_id TEXT,event TEXT,recipient_email TEXT,note TEXT,created_at TEXT);
    CREATE TABLE official_channel_media (
      id TEXT PRIMARY KEY, organization_id TEXT, channel_id TEXT, media_kind TEXT,
      width INTEGER, height INTEGER, duration_ms INTEGER, orientation TEXT, archive_asset_id TEXT,
      inclusion_status TEXT, release_status TEXT, automatic_publish INTEGER, automatic_syndication INTEGER,
      public_approved_at TEXT, public_approved_by TEXT, updated_at TEXT
    );
    CREATE TABLE media_uploads (
      id TEXT PRIMARY KEY, target_media_id TEXT, organization_id TEXT, asset_id TEXT,
      rights_confirmed INTEGER, public_release_confirmed INTEGER, music_rights_status TEXT, version INTEGER DEFAULT 1, initiated_by TEXT DEFAULT 'uploader@fixture.test'
    );
    CREATE TABLE media_assets (
      id TEXT PRIMARY KEY, organization_id TEXT, status TEXT, provider_asset_id TEXT, video_provider TEXT
    );
    CREATE TABLE media_asset_video_metadata (
      asset_id TEXT PRIMARY KEY, organization_id TEXT, provider_asset_id TEXT,
      width INTEGER, height INTEGER, duration_ms INTEGER, verified_at TEXT
    );
    CREATE TABLE official_channel_media_playback (media_id TEXT PRIMARY KEY, playback_status TEXT);
  `);
  return raw;
}

function seed(raw, id, { browser, measured, assetProvider }) {
  const provider = assetProvider ?? `${id}_provider`;
  raw
    .prepare(
      `INSERT INTO official_channel_media
    (id, organization_id, channel_id, media_kind, width, height, duration_ms, archive_asset_id,
     inclusion_status, release_status, automatic_publish, automatic_syndication)
    VALUES (?, 'org_tngo', 'channel_brand', 'video', ?, ?, ?, ?, 'included_private', 'draft_only', 0, 0)
  `,
    )
    .run(id, browser.width, browser.height, browser.durationMs, `${id}_asset`);
  raw
    .prepare(
      `INSERT INTO media_uploads
    (id, target_media_id, organization_id, asset_id, rights_confirmed, public_release_confirmed, music_rights_status)
    VALUES (?, ?, 'org_tngo', ?, 1, 1, 'owned')
  `,
    )
    .run(`${id}_upload`, id, `${id}_asset`);
  raw
    .prepare(
      `INSERT INTO media_assets (id, organization_id, status, provider_asset_id, video_provider)
    VALUES (?, 'org_tngo', 'ready', ?, 'cloudflare_stream')
  `,
    )
    .run(`${id}_asset`, provider);
  raw
    .prepare(
      "INSERT INTO official_channel_media_playback (media_id, playback_status) VALUES (?, 'stream_ready')",
    )
    .run(id);
  if (measured) {
    raw
      .prepare(
        `INSERT INTO media_asset_video_metadata
      (asset_id, organization_id, provider_asset_id, width, height, duration_ms, verified_at)
      VALUES (?, 'org_tngo', ?, ?, ?, ?, '2026-10-15T00:00:00Z')
    `,
      )
      .run(
        `${id}_asset`,
        measured.providerAssetId ?? provider,
        measured.width,
        measured.height,
        measured.durationMs,
      );
  }
}

test("film and Story publish use the measured Stream size", async () => {
  const source = await readFile(
    new URL(
      "../app/api/brand-studio/channels/[slug]/official-media/[mediaId]/publish/route.ts",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(source, /media_asset_video_metadata metadata/);
  assert.match(source, /metadata\.provider_asset_id = ma\.provider_asset_id/);
  assert.doesNotMatch(source, /ocm\.width|ocm\.height|ocm\.duration_ms/);

  const raw = database();
  const db = {
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.run());
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
    prepare: (sql) => ({
      bind: (...args) => ({
        async first() {
          return raw.prepare(sql).get(...args) ?? null;
        },
        async run() {
          const result = raw.prepare(sql).run(...args);
          return { meta: { changes: Number(result.changes) } };
        },
      }),
    }),
  };
  class BrandStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const route = await load(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/publish/route.ts",
    {
      ...(await load("lib/server/studio-media-mail.ts")),
      getD1: () => db,
      studioPublicationStatements: async () => [],
      ...(await load("lib/domain/upload-standard.ts")),
      ...(await load("lib/domain/vetted-publish.ts")),
      BrandStudioInputError,
      brandStudioError: (reason) =>
        reason instanceof BrandStudioInputError
          ? Response.json(
              { error: reason.code, message: reason.message },
              { status: reason.status },
            )
          : Response.json(
              { error: "CHANNEL_STUDIO_REQUEST_FAILED", message: String(reason) },
              { status: 500 },
            ),
      requireBrandChannel: async () => ({
        channel: {
          id: "channel_brand",
          channelType: "manufacturer",
          verificationStatus: "verified",
          publishingStatus: "active",
        },
        principal: { actor: "brand@example.com" },
      }),
    },
  );
  async function publish(mediaId) {
    const response = await route.POST(
      new Request("https://tngo.tv/publish", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://tngo.tv" },
        body: JSON.stringify({ action: "publish" }),
      }),
      { params: Promise.resolve({ slug: "grayboe-rifle-stocks", mediaId }) },
    );
    return { status: response.status, body: await response.json() };
  }

  seed(raw, "browser_film", {
    browser: { width: 1920, height: 1080, durationMs: 90_000 },
    measured: { width: 1280, height: 720, durationMs: 90_000 },
  });
  const wrong = await publish("browser_film");
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, "UPLOAD_STANDARD_REJECTED");
  assert.match(wrong.body.message, /1280×720/);
  assert.equal(
    raw
      .prepare(
        "SELECT release_status AS status FROM official_channel_media WHERE id = 'browser_film'",
      )
      .get().status,
    "draft_only",
  );

  seed(raw, "measured_film", {
    browser: { width: 640, height: 360, durationMs: 1_000 },
    measured: { width: 1920, height: 1080, durationMs: 4 * 60 * 60 * 1000 },
  });
  const film = await publish("measured_film");
  assert.equal(film.status, 200, JSON.stringify(film.body));
  assert.equal(film.body.status, "public_preview");
  assert.equal(
    raw
      .prepare(
        "SELECT count(*) n FROM studio_media_mail WHERE media_id='measured_film' AND event='published'",
      )
      .get().n,
    1,
  );

  seed(raw, "long_story", {
    browser: { width: 1080, height: 1920, durationMs: 20_000 },
    measured: { width: 1080, height: 1920, durationMs: 181_000 },
  });
  const story = await publish("long_story");
  assert.equal(story.status, 400);
  assert.match(story.body.message, /no longer than 3 minutes/);

  seed(raw, "short_story", {
    browser: { width: 1920, height: 1080, durationMs: 600_000 },
    measured: { width: 1080, height: 1920, durationMs: 180_000 },
  });
  const acceptedStory = await publish("short_story");
  assert.equal(acceptedStory.status, 200, JSON.stringify(acceptedStory.body));

  seed(raw, "unmeasured", {
    browser: { width: 1920, height: 1080, durationMs: 90_000 },
    measured: null,
  });
  const missing = await publish("unmeasured");
  assert.equal(missing.status, 400);
  assert.match(missing.body.message, /unknown size/);

  seed(raw, "stale_measure", {
    browser: { width: 1920, height: 1080, durationMs: 90_000 },
    assetProvider: "current_provider",
    measured: { width: 1920, height: 1080, durationMs: 90_000, providerAssetId: "old_provider" },
  });
  const stale = await publish("stale_measure");
  assert.equal(stale.status, 400);
  assert.match(stale.body.message, /unknown size/);
  raw.exec("UPDATE channels SET trusted_publisher=0");
  seed(raw, "needs_review", {
    browser: { width: 1920, height: 1080, durationMs: 10000 },
    measured: { width: 1920, height: 1080, durationMs: 10000 },
  });
  assert.equal((await publish("needs_review")).body.error, "REVIEW_STILL_REQUIRED");
  raw
    .prepare(
      "INSERT INTO studio_media_reviews VALUES (?,'org_tngo','channel_brand',?,1,'changes_requested')",
    )
    .run("needs_review", "needs_review_asset");
  assert.equal((await publish("needs_review")).body.error, "REVIEW_STILL_REQUIRED");
  raw.exec("UPDATE studio_media_reviews SET status='approved'");
  raw.exec("UPDATE media_uploads SET version=2 WHERE target_media_id='needs_review'");
  assert.equal(
    (await publish("needs_review")).body.error,
    "REVIEW_STILL_REQUIRED",
    "new rights revisions invalidate review",
  );
  raw.exec("UPDATE studio_media_reviews SET upload_version=2");
  assert.equal((await publish("needs_review")).status, 200);
  raw.close();
});
