import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";

const helper = await build({
  entryPoints: ["lib/server/public-watch-film.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "watch-fixture",
      setup(b) {
        b.onResolve({ filter: /\/db$/ }, () => ({ path: "db", namespace: "fixture" }));
        b.onResolve({ filter: /public-creator-film$/ }, () => ({
          path: "creator",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /founding-brand-channels$/ }, () => ({
          path: "channel",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /mux-playback$/ }, () => ({
          path: "mux",
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          contents:
            a.path === "creator"
              ? "export const getPublicCreatorFilm=async()=>null;"
              : a.path === "channel"
                ? "export const getVerifiedBrandChannel=async slug=>globalThis.__watchFixture.channel(slug);export const getVerifiedFoundingBrandChannels=async()=>globalThis.__watchFixture.catalogue();"
                : a.path === "db"
                  ? "export const getD1=()=>globalThis.__watchFixture.db;"
                  : "export const muxPlaybackConfigured=()=>globalThis.__watchFixture.signing;",
          loader: "js",
        }));
      },
    },
  ],
});
const {
  getPublicWatchFilm,
  getPublicShortFormPage,
  getPublicBrandShortFormCandidates,
  listPublicWatchFilms,
  listPlayableBrandTitleIds,
} = await import(
  "data:text/javascript;base64," + Buffer.from(helper.outputFiles[0].text).toString("base64")
);

// Minimal SQL tables isolate lookup authorization from unrelated write-time triggers.
// Columns are checked against the repository migrations below.
const rows = {
  media_asset_mux_playback: {
    asset_id: "asset",
    playback_id: "MuxPlaybackId123",
    status: "ready",
    playback_policy: "signed",
  },
  official_channel_video_details: {
    media_id: "film",
    organization_id: "org_tngo",
    channel_id: "channel",
    video_format: "standard",
  },
  media_asset_video_metadata: {
    asset_id: "asset",
    organization_id: "org_tngo",
    provider_asset_id: "private-provider-id",
    width: 1080,
    height: 1920,
    duration_ms: 60000,
    verified_at: "2026-10-02",
  },
  channels: {
    id: "channel",
    organization_id: "org_tngo",
    slug: "hardy-rifles",
    name: "Hardy Rifles",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
  },
  official_channel_media: {
    id: "film",
    organization_id: "org_tngo",
    channel_id: "channel",
    title: "Private filename.mp4",
    source_path: "private/import/original.mp4",
    mime_type: "video/mp4",
    duration_ms: 123000,
    archive_asset_id: "asset",
    media_kind: "video",
    inclusion_status: "included_public",
    release_status: "public_preview",
    public_approved_at: "2026-09-01",
    automatic_publish: 0,
    automatic_syndication: 0,
    studio_title: null,
    studio_label: null,
  },
  channel_relationship_disclosures: {
    channel_id: "channel",
    organization_id: "org_tngo",
    disclosure_kind: "official_channel_authorship",
    disclosure_text: "From Hardy Rifles’ official channel.",
    status: "active",
    version: 1,
  },
  official_channel_media_editorial_versions: {
    media_id: "film",
    version: 1,
    status: "approved",
    curated_title: "Approved film",
    curated_synopsis: "Approved synopsis",
    card_artwork_path: "/brands/hardy/media/hardy-hunter-forest.webp",
  },
  official_channel_media_playback: {
    media_id: "film",
    playback_status: "stream_ready",
    source_kind: "mux",
  },
  media_assets: {
    id: "asset",
    organization_id: "org_tngo",
    filename: "Original.mp4",
    sha256: "a".repeat(64),
    status: "ready",
    video_provider: "mux",
    stream_access_policy: "signed_required",
    provider_asset_id: "private-provider-id",
  },
  media_uploads: {
    organization_id: "org_tngo",
    channel_id: "channel",
    target_media_id: "film",
    asset_id: "asset",
    rights_confirmed: 1,
    public_release_confirmed: 1,
    music_rights_status: "licensed",
  },
};
const slotView = await readFile(
  new URL("../drizzle/0213_verified_studio_video_slots.sql", import.meta.url),
  "utf8",
);
function fixture(changes = {}) {
  const raw = new DatabaseSync(":memory:");
  for (const [table, base] of Object.entries(rows)) {
    const film =
      table === "media_asset_video_metadata" &&
      changes.official_channel_video_details?.video_format !== "short_form";
    const row = { ...base, ...(film ? { width: 1920, height: 1080 } : {}), ...changes[table] };
    raw.exec(
      `CREATE TABLE ${table} (${Object.keys(base)
        .map((key) => `${key} ${typeof base[key] === "number" ? "INTEGER" : "TEXT"}`)
        .join(",")})`,
    );
    raw
      .prepare(
        `INSERT INTO ${table} VALUES(${Object.keys(base)
          .map(() => "?")
          .join(",")})`,
      )
      .run(...Object.keys(base).map((key) => row[key]));
  }
  raw.exec(slotView);
  globalThis.__watchFixture = {
    signing: true,
    channel: async (slug) => ({
      slug,
      name: raw.prepare("SELECT name FROM channels").get().name,
      officialChannelDisclosure: raw
        .prepare(
          "SELECT disclosure_text FROM channel_relationship_disclosures WHERE status='active' ORDER BY version DESC LIMIT 1",
        )
        .get().disclosure_text,
    }),
    db: {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              first: async () => raw.prepare(sql).get(...args) ?? null,
              all: async () => ({ results: raw.prepare(sql).all(...args) }),
            };
          },
        };
      },
    },
  };
  globalThis.__watchFixture.catalogue = async () => {
    const channel = await globalThis.__watchFixture.channel(
      raw.prepare("SELECT slug FROM channels").get().slug,
    );
    return channel ? [channel] : [];
  };
  return raw;
}

test("public watch returns only approved metadata and no private delivery fields", async () => {
  const db = fixture();
  try {
    assert.deepEqual(await getPublicWatchFilm("film"), {
      captionsEndpoint: "/api/v1/watch/film/captions",
      id: "film",
      shortForm: false,
      thumbnailPath: "/api/v1/watch/film/thumbnail?v=MuxPlaybackId123&f=q",
      title: "Approved film",
      description: "Approved synopsis",
      publishedAt: "2026-09-01",
      channelSlug: "hardy-rifles",
      channelName: "Hardy Rifles",
      disclosure: "From Hardy Rifles’ official channel.",
      artworkPath: null,
      durationMs: 123000,
    });
    assert.equal(await getPublicWatchFilm("unknown"), null);
    assert.equal(await getPublicWatchFilm("film' OR 1=1 --"), null);
  } finally {
    db.close();
  }
});

test("latest approved editorial and latest active authorship disclosure win over drafts and inactive records", async () => {
  const db = fixture();
  try {
    db.exec(
      "INSERT INTO official_channel_media_editorial_versions VALUES('film',2,'approved','New approved title','Public updated synopsis','/private/unlisted.webp'); INSERT INTO official_channel_media_editorial_versions VALUES('film',3,'draft','SECRET DRAFT','SECRET SYNOPSIS','/private/draft.webp'); INSERT INTO channel_relationship_disclosures VALUES('channel','org_tngo','official_channel_authorship','Updated official disclosure','active',2); INSERT INTO channel_relationship_disclosures VALUES('channel','org_tngo','official_channel_authorship','Inactive secret','inactive',3)",
    );
    const film = await getPublicWatchFilm("film");
    assert.equal(film.title, "New approved title");
    assert.equal(film.disclosure, "Updated official disclosure");
    assert.equal(film.artworkPath, null);
    assert.ok(!JSON.stringify(film).includes("SECRET"));
  } finally {
    db.close();
  }
});

const gates = [
  ["channels", "organization_id", "other"],
  ["channels", "channel_type", "creator"],
  ["channels", "verification_status", "pending"],
  ["channels", "publishing_status", "suspended"],
  ["official_channel_media", "organization_id", "other"],
  ["official_channel_media", "media_kind", "image"],
  ["official_channel_media", "mime_type", "image/jpeg"],
  ["official_channel_media", "inclusion_status", "included_private"],
  ["official_channel_media", "release_status", "private"],
  ["official_channel_media", "public_approved_at", null],
  ["official_channel_media", "automatic_publish", 1],
  ["official_channel_media", "automatic_syndication", 1],
  ["official_channel_media_editorial_versions", "status", "draft"],
  ["official_channel_media_editorial_versions", "curated_title", "  "],
  ["channel_relationship_disclosures", "organization_id", "other"],
  ["channel_relationship_disclosures", "status", "inactive"],
  ["channel_relationship_disclosures", "disclosure_kind", "paid_sponsorship"],
  ["channel_relationship_disclosures", "disclosure_text", " "],
  ["official_channel_media_playback", "playback_status", "stream_error"],
  ["official_channel_media_playback", "source_kind", "public_site_asset"],
  ["media_assets", "organization_id", "other"],
  ["media_assets", "status", "processing"],
  ["media_assets", "video_provider", "other"],
  ["media_assets", "stream_access_policy", "public"],
  ["media_assets", "provider_asset_id", null],
  ["media_assets", "filename", "photo.jpg"],
  ["media_uploads", "organization_id", "other"],
  ["media_uploads", "channel_id", "other"],
  ["media_uploads", "target_media_id", "other"],
  ["media_uploads", "asset_id", "other"],
  ["media_uploads", "rights_confirmed", 0],
  ["media_uploads", "public_release_confirmed", 0],
  ["media_uploads", "music_rights_status", "unconfirmed"],
  ["official_channel_media", "source_path", "Grayboe/Custom Nation.mp4"],
  ["media_assets", "filename", "Tactical-Nation.mp4"],
  ["media_assets", "sha256", "de4d159171f6543eeb0a3800f0fd70a4c51cd5faac996bd63433c089ff11e0fc"],
];
for (const [table, key, value] of gates)
  test(`watch eligibility rejects ${table}.${key}=${value}`, async () => {
    const db = fixture({ [table]: { [key]: value } });
    try {
      assert.equal(await getPublicWatchFilm("film"), null);
    } finally {
      db.close();
    }
  });

test("unconfigured signing hides the film and new verified brands need no registry entry", async () => {
  const db = fixture({
    channels: { slug: "new-brand", name: "New brand" },
    official_channel_media: { duration_ms: null },
  });
  try {
    const film = await getPublicWatchFilm("film");
    assert.equal(film.channelSlug, "new-brand");
    assert.equal(film.artworkPath, null);
    assert.ok(!("durationMs" in film));
    assert.ok(!("uploadDate" in film));
    globalThis.__watchFixture.signing = false;
    assert.equal(await getPublicWatchFilm("film"), null);
  } finally {
    db.close();
  }
});

// Keep the isolated query fixture aligned with actual migrated column names.
test("watch fixture tables and columns exist in the complete migration schema", async () => {
  const { readdir } = await import("node:fs/promises");
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of (await readdir(new URL("../drizzle/", import.meta.url)))
      .filter((name) => /^\d.*\.sql$/.test(name))
      .sort())
      db.exec(await readFile(new URL(`../drizzle/${name}`, import.meta.url), "utf8"));
    for (const [table, row] of Object.entries(rows)) {
      const columns = new Set(
        db
          .prepare(`PRAGMA table_info(${table})`)
          .all()
          .map((column) => column.name),
      );
      for (const name of Object.keys(row)) assert.ok(columns.has(name), `${table}.${name}`);
    }
  } finally {
    db.close();
  }
});

test("withdrawn approved brand projection suppresses a film despite stale active channel rows", async () => {
  const db = fixture();
  try {
    globalThis.__watchFixture.channel = async () => null;
    assert.equal(await getPublicWatchFilm("film"), null);
  } finally {
    db.close();
  }
});

test("dynamic film artwork uses only its resolved approved profile hero, never an arbitrary editorial path", async () => {
  const db = fixture({
    channels: { slug: "new-brand", name: "New brand" },
    official_channel_media_editorial_versions: { card_artwork_path: "/private/unapproved.webp" },
  });
  try {
    globalThis.__watchFixture.channel = async () => ({
      name: "New brand",
      officialChannelDisclosure: "Approved official authorship",
      hero: { image: "/api/v1/brand-artwork/new-brand/channel_hero" },
    });
    const film = await getPublicWatchFilm("film");
    assert.equal(film.artworkPath, "/api/v1/brand-artwork/new-brand/channel_hero");
    assert.equal(film.disclosure, "Approved official authorship");
    globalThis.__watchFixture.channel = async () => ({
      name: "New brand",
      officialChannelDisclosure: "Approved official authorship",
      hero: { image: "/api/v1/brand-artwork/other-brand/channel_hero" },
    });
    assert.equal((await getPublicWatchFilm("film")).artworkPath, null);
  } finally {
    db.close();
  }
});

test("short-form public projection requires explicit format and current trusted dimensions/duration", async () => {
  const db = fixture({ official_channel_video_details: { video_format: "short_form" } });
  try {
    assert.equal((await getPublicWatchFilm("film")).shortForm, true);
    assert.equal((await getPublicWatchFilm("film")).durationMs, 60000);
    for (const [column, value] of [
      ["width", 1920],
      ["height", 1080],
      ["duration_ms", 180001],
      ["provider_asset_id", "replaced"],
      ["organization_id", "other"],
    ]) {
      const original = db
        .prepare(`SELECT ${column} AS value FROM media_asset_video_metadata`)
        .get().value;
      db.prepare(`UPDATE media_asset_video_metadata SET ${column}=?`).run(value);
      assert.equal(await getPublicWatchFilm("film"), null);
      db.prepare(`UPDATE media_asset_video_metadata SET ${column}=?`).run(original);
    }
    db.exec("DELETE FROM media_asset_video_metadata");
    assert.equal(await getPublicWatchFilm("film"), null);
  } finally {
    db.close();
  }
});

function addFilm(db, id, overrides = {}) {
  for (const table of [
    "official_channel_media",
    "official_channel_video_details",
    "official_channel_media_editorial_versions",
    "official_channel_media_playback",
    "media_assets",
    "media_asset_video_metadata",
    "media_uploads",
  ]) {
    const row = { ...rows[table] };
    for (const key of Object.keys(row)) {
      if (["media_id", "target_media_id"].includes(key)) row[key] = id;
      if (["asset_id", "archive_asset_id"].includes(key)) row[key] = "asset_" + id;
    }
    if (table === "official_channel_media") row.id = id;
    if (table === "media_assets") row.id = "asset_" + id;
    if (table === "official_channel_video_details") row.video_format = "short_form";
    Object.assign(row, overrides[table] ?? {});
    db.prepare(
      `INSERT INTO ${table} (${Object.keys(row).join(",")}) VALUES (${Object.keys(row)
        .map(() => "?")
        .join(",")})`,
    ).run(...Object.values(row));
  }
}
test("short-form discovery uses stable keyset pages without duplicate or lost approved films", async () => {
  const db = fixture();
  try {
    for (let i = 0; i < 60; i++) addFilm(db, "film_" + String(i).padStart(3, "0"));
    const ids = [];
    let cursor = null;
    let pages = 0;
    do {
      const page = await getPublicShortFormPage(null, cursor);
      assert.ok(page.items.length <= 24);
      ids.push(...page.items.map((f) => f.id));
      cursor = page.next;
      pages++;
      assert.ok(pages <= 4);
    } while (cursor);
    assert.equal(pages, 3);
    assert.equal(ids.length, 60);
    assert.equal(new Set(ids).size, 60);
    assert.equal((await getPublicShortFormPage("missing", null)).items.length, 0);
    const page = await getPublicShortFormPage("hardy-rifles", null);
    assert.equal(page.items.length, 24);
    assert.ok(!JSON.stringify(page).includes("private-provider-id"));
  } finally {
    db.close();
  }
});
test("discovery filters withheld media and profiles while allowing bounded scan continuation", async () => {
  const db = fixture();
  try {
    for (let i = 0; i < 50; i++)
      addFilm(db, "z_" + String(i).padStart(3, "0"), {
        official_channel_media: { source_path: "Grayboe/Custom Nation.mp4" },
      });
    addFilm(db, "a_valid");
    const first = await getPublicShortFormPage(null, null);
    assert.deepEqual(first.items, []);
    assert.ok(first.next);
    const second = await getPublicShortFormPage(null, first.next);
    assert.deepEqual(
      second.items.map((f) => f.id),
      ["a_valid"],
    );
    assert.equal(second.next, null);
    globalThis.__watchFixture.catalogue = async () => [];
    assert.deepEqual((await getPublicShortFormPage(null, null)).items, []);
    globalThis.__watchFixture.signing = false;
    await assert.rejects(getPublicShortFormPage(null, null), /UNAVAILABLE/);
  } finally {
    db.close();
  }
});
for (const [table, key, value] of gates)
  test(`discovery preserves playback exclusion ${table}.${key}`, async () => {
    const db = fixture({
      official_channel_video_details: { video_format: "short_form" },
      [table]: { [key]: value },
    });
    try {
      assert.deepEqual((await getPublicShortFormPage(null, null)).items, []);
    } finally {
      db.close();
    }
  });

test("shared-feed Brand candidates normalize timestamps and retain approved profile filtering", async () => {
  const db = fixture({
    official_channel_video_details: { video_format: "short_form" },
    official_channel_media: { public_approved_at: "2026-10-08 12:30:00" },
  });
  try {
    const rows = await getPublicBrandShortFormCandidates(null, null);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].publishedAt, "2026-10-08T12:30:00.000Z");
    assert.equal(rows[0].film.id, "film");
    assert.deepEqual(
      await getPublicBrandShortFormCandidates(null, {
        id: "film",
        publishedAt: rows[0].publishedAt,
      }),
      [],
    );
    globalThis.__watchFixture.catalogue = async () => [];
    const hidden = await getPublicBrandShortFormCandidates(null, null);
    assert.equal(hidden[0].film, null);
  } finally {
    db.close();
  }
});

const landscape = {
  media_asset_video_metadata: { width: 1920, height: 1080, duration_ms: 123000 },
};
test("long-form list returns approved 16:9 films with the single-film projection and no private delivery fields", async () => {
  const db = fixture(landscape);
  try {
    const films = await listPublicWatchFilms();
    assert.deepEqual(films, [await getPublicWatchFilm("film")]);
    assert.equal(films[0].shortForm, false);
    assert.ok(!JSON.stringify(films).includes("private-provider-id"));
    assert.equal((await listPublicWatchFilms({ channelSlug: "hardy-rifles" })).length, 1);
    assert.deepEqual(await listPublicWatchFilms({ channelSlug: "missing" }), []);
    assert.deepEqual(await listPublicWatchFilms({ channelSlug: "x' OR 1=1 --" }), []);
  } finally {
    db.close();
  }
});
test("long-form list excludes short-form (9:16) and portrait films", async () => {
  const shortForm = fixture({ official_channel_video_details: { video_format: "short_form" } });
  try {
    assert.deepEqual(await listPublicWatchFilms(), []);
  } finally {
    shortForm.close();
  }
  const portrait = fixture({ media_asset_video_metadata: { width: 1080, height: 1920 } });
  try {
    assert.deepEqual(await listPublicWatchFilms(), []);
    portrait.exec("DELETE FROM media_asset_video_metadata");
    assert.equal(
      (await listPublicWatchFilms()).length,
      0,
      "films without trusted dimensions keep the placeholder",
    );
  } finally {
    portrait.close();
  }
});
test("long-form list is bounded, newest first, and empty without signed playback", async () => {
  const db = fixture(landscape);
  try {
    for (let i = 0; i < 30; i++)
      addFilm(db, "long_" + String(i).padStart(3, "0"), {
        official_channel_video_details: { video_format: "standard" },
        media_asset_video_metadata: { width: 1920, height: 1080 },
        official_channel_media: {
          public_approved_at: "2026-10-" + String(1 + (i % 28)).padStart(2, "0"),
        },
      });
    const films = await listPublicWatchFilms();
    assert.equal(films.length, 24);
    assert.equal(new Set(films.map((f) => f.id)).size, 24);
    assert.equal((await listPublicWatchFilms({ limit: 3 })).length, 3);
    globalThis.__watchFixture.catalogue = async () => [];
    assert.deepEqual(await listPublicWatchFilms(), []);
    globalThis.__watchFixture.signing = false;
    assert.deepEqual(await listPublicWatchFilms(), []);
  } finally {
    db.close();
  }
});
for (const [table, key, value] of gates)
  test(`long-form list preserves playback exclusion ${table}.${key}`, async () => {
    const db = fixture({ ...landscape, [table]: { ...landscape[table], [key]: value } });
    try {
      assert.deepEqual(await listPublicWatchFilms(), []);
    } finally {
      db.close();
    }
  });

test("Studio playable counts use the same public gates: a film, a Story, or nothing", async () => {
  let db = fixture();
  try {
    assert.deepEqual(await listPlayableBrandTitleIds(), { films: ["film"], stories: [] });
  } finally {
    db.close();
  }
  db = fixture({ official_channel_video_details: { video_format: "short_form" } });
  try {
    assert.deepEqual(await listPlayableBrandTitleIds(), { films: [], stories: ["film"] });
  } finally {
    db.close();
  }
  for (const [table, key, value] of [
    ["official_channel_media", "inclusion_status", "included_private"],
    ["official_channel_media_playback", "playback_status", "stream_error"],
    ["media_uploads", "rights_confirmed", 0],
  ]) {
    db = fixture({ [table]: { [key]: value } });
    try {
      assert.deepEqual(await listPlayableBrandTitleIds(), { films: [], stories: [] });
    } finally {
      db.close();
    }
  }
  db = fixture();
  try {
    globalThis.__watchFixture.signing = false;
    assert.deepEqual(await listPlayableBrandTitleIds(), { films: [], stories: [] });
  } finally {
    db.close();
  }
});
