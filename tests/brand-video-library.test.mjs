import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load, insert } from "./helpers/studios-fixture.mjs";

async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort()) {
    raw.exec(await readFile("drizzle/" + file, "utf8"));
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
    async run() {
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  let beforeBatch = null;
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      if (beforeBatch) {
        const run = beforeBatch;
        beforeBatch = null;
        run();
      }
      raw.exec("BEGIN IMMEDIATE");
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        raw.exec("COMMIT");
        return result;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const deps = {
    getD1: () => db,
    requestId: () => crypto.randomUUID(),
    ...(await load("lib/server/crypto.ts")),
  };
  Object.assign(deps, await load("lib/server/brand-studio.ts", deps));
  Object.assign(deps, await load("lib/server/brand-capabilities.ts", deps));
  const helpers = await load("lib/server/brand-video-library.ts", deps);
  const channel = raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get().id;
  const other = raw.prepare("SELECT id FROM channels WHERE slug='hardy-rifles'").get().id;
  for (const [id, channelId, kind] of [
    ["video", channel, "video"],
    ["foreign", other, "video"],
    ["image", channel, "image"],
  ]) {
    insert(raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: channelId,
      source_file_id: id,
      media_kind: kind,
      inclusion_status: "included_private",
      release_status: "draft_only",
    });
  }
  const request = new Request("https://fixture.test/save");
  const save = (expectedVersion, category = "instructional", mediaId = "video") =>
    helpers.saveCategory(channel, mediaId, "editor@fixture.test", request, {
      expectedVersion,
      category,
    });
  return {
    raw,
    db,
    deps,
    helpers,
    channel,
    other,
    request,
    save,
    race(fn) {
      beforeBatch = fn;
    },
  };
}

test("private categorisation and CAS audit leave all release fields untouched", async () => {
  const f = await fixture();
  try {
    const original = f.raw.prepare("SELECT * FROM official_channel_media WHERE id='video'").get();
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), {});
    assert.deepEqual(await f.save(0), {
      mediaId: "video",
      category: "instructional",
      videoFormat: "standard",
      version: 1,
      showOnChannel: false,
      selectedAt: null,
      displacedMediaIds: [],
    });
    assert.deepEqual((await f.helpers.getCategoryMap(f.channel)).video, {
      category: "instructional",
      videoFormat: "standard",
      shortFormEligible: false,
      version: 1,
      showOnChannel: false,
      selectedAt: null,
    });
    await assert.rejects(f.save(0), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    await f.save(1, "product");
    await assert.rejects(f.save(1, "general"), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    assert.equal(
      f.raw
        .prepare(
          "SELECT count(*) AS n FROM channel_audit_events WHERE action='channel_video.category_saved'",
        )
        .get().n,
      2,
    );
    assert.deepEqual(
      f.raw.prepare("SELECT * FROM official_channel_media WHERE id='video'").get(),
      original,
    );
    assert.deepEqual(await f.helpers.getCategoryMap(f.other), {});
  } finally {
    f.raw.close();
  }
});

test("invalid categories, versions and foreign/image identities are rejected", async () => {
  const f = await fixture();
  try {
    for (const category of ["publish", "", null, 4])
      await assert.rejects(f.save(0, category), (e) => e.code === "VIDEO_CATEGORY_INVALID");
    for (const version of [-1, 1.5, "0", null])
      await assert.rejects(f.save(version), (e) => e.code === "VIDEO_VERSION_REQUIRED");
    for (const id of ["foreign", "image", "absent"])
      await assert.rejects(f.save(0, "general", id), (e) => e.code === "VIDEO_NOT_FOUND");
    assert.equal(
      f.raw.prepare("SELECT count(*) AS n FROM official_channel_video_details").get().n,
      0,
    );
    const sql =
      "INSERT INTO official_channel_video_details (media_id,organization_id,channel_id,category,version,updated_by,updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)";
    assert.throws(
      () => f.raw.prepare(sql).run("foreign", "org_tngo", f.channel, "general", "editor", "now"),
      /channel video/,
    );
    assert.throws(
      () => f.raw.prepare(sql).run("image", "org_tngo", f.channel, "general", "editor", "now"),
      /channel video/,
    );
    await f.save(0);
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE official_channel_video_details SET channel_id=? WHERE media_id='video'")
          .run(f.other),
      /identity cannot change/,
    );
    assert.throws(
      () =>
        f.raw
          .prepare("UPDATE official_channel_media SET media_kind='image' WHERE id='video'")
          .run(),
      /identity cannot change/,
    );
  } finally {
    f.raw.close();
  }
});

test("audit failure rolls back category write", async () => {
  const f = await fixture();
  try {
    f.raw.exec(
      "CREATE TRIGGER fail_video_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='channel_video.category_saved' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    );
    await assert.rejects(f.save(0), /audit unavailable/);
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), {});
  } finally {
    f.raw.close();
  }
});

test("PATCH requires scoped editor and same origin before parsing or saving", async () => {
  let calls = 0;
  const route = await load(
    "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/library/route.ts",
    {
      requireBrandChannel: async (request, slug, role, options) => {
        assert.equal(slug, "brand");
        assert.equal(role, "brand_editor");
        assert.equal(options.sameOrigin, true);
        return { response: new Response("Forbidden", { status: 403 }) };
      },
      saveCategory: async () => {
        calls++;
      },
    },
  );
  assert.equal(
    (
      await route.PATCH(new Request("https://fixture.test/save", { method: "PATCH" }), {
        params: Promise.resolve({ slug: "brand", mediaId: "video" }),
      })
    ).status,
    403,
  );
  assert.equal(calls, 0);
});

function ready(f, id) {
  if (!f.raw.prepare("SELECT id FROM official_channel_media WHERE id=?").get(id)) {
    insert(f.raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: f.channel,
      source_file_id: id,
      media_kind: "video",
      inclusion_status: "included_private",
      release_status: "draft_only",
    });
  }
  f.raw
    .prepare(
      "UPDATE official_channel_media SET inclusion_status='included_public',release_status='public_preview',public_approved_at='2026-10-01T00:00:00Z',public_approved_by='owner' WHERE id=?",
    )
    .run(id);
  insert(f.raw, "official_channel_media_playback", {
    media_id: id,
    playback_status: "stream_ready",
    source_kind: "cloudflare_stream",
  });
  insert(f.raw, "media_assets", {
    id: "asset_" + id,
    organization_id: "org_tngo",
    kind: "video",
    status: "ready",
    video_provider: "cloudflare_stream",
    provider_asset_id: "provider_" + id,
    stream_access_policy: "signed_required",
    filename: id + ".mp4",
    mime_type: "video/mp4",
    created_by: "editor",
  });
  f.raw
    .prepare("UPDATE official_channel_media SET archive_asset_id=? WHERE id=?")
    .run("asset_" + id, id);
  insert(f.raw, "media_uploads", {
    id: "upload_" + id,
    organization_id: "org_tngo",
    channel_id: f.channel,
    target_media_id: id,
    asset_id: "asset_" + id,
    rights_confirmed: 1,
    public_release_confirmed: 1,
    music_rights_status: "licensed",
    idempotency_key: id,
    storage_key: id,
    provider_upload_id: id,
  });
}
function select(f, id, version = 0, category = "general", showOnChannel = true) {
  return f.helpers.saveCategory(f.channel, id, "editor@fixture.test", f.request, {
    expectedVersion: version,
    category,
    showOnChannel,
  });
}
test("fourth selected video returns oldest selection to public library, separate instructional capacity", async () => {
  const f = await fixture();
  try {
    for (const id of ["f1", "f2", "f3", "f4", "i1", "i2", "i3", "i4"]) ready(f, id);
    for (const [index, id] of ["f1", "f2", "f3"].entries()) {
      await select(f, id);
      f.raw
        .prepare("UPDATE official_channel_video_details SET selected_at=? WHERE media_id=?")
        .run(`2026-09-0${index + 1}T00:00:00Z`, id);
    }
    for (const id of ["i1", "i2", "i3"]) await select(f, id, 0, "instructional");
    const before = f.raw.prepare("SELECT * FROM official_channel_media WHERE id='f1'").get();
    assert.deepEqual((await select(f, "f4")).displacedMediaIds, ["f1"]);
    const map = await f.helpers.getCategoryMap(f.channel);
    assert.equal(map.f1.showOnChannel, false);
    assert.equal(map.f1.version, 2);
    assert.equal(map.f1.selectedAt, null);
    assert.equal(Object.values(map).filter((r) => r.showOnChannel).length, 6);
    assert.deepEqual(
      f.raw.prepare("SELECT * FROM official_channel_media WHERE id='f1'").get(),
      before,
    );
    const audit = f.raw
      .prepare(
        "SELECT payload_json FROM channel_audit_events WHERE action='channel_video.returned_to_library' AND entity_id='f1'",
      )
      .get();
    assert.equal(JSON.parse(audit.payload_json).selectedMediaId, "f4");
    const preservedAt = map.f2.selectedAt;
    await select(f, "f2", 1, "product");
    assert.notEqual((await f.helpers.getCategoryMap(f.channel)).f2.selectedAt, preservedAt);
    assert.equal((await f.helpers.getCategoryMap(f.channel)).f2.category, "product");
    const moved = await select(f, "f2", 2, "instructional");
    assert.equal(moved.displacedMediaIds.length, 1);
    assert.notEqual(moved.selectedAt, preservedAt);
    const final = await f.helpers.getCategoryMap(f.channel);
    assert.equal(
      Object.values(final).filter((r) => r.showOnChannel && r.category === "instructional").length,
      3,
    );
    assert.equal(
      Object.values(final).filter((r) => r.showOnChannel && r.category !== "instructional").length,
      2,
    );
  } finally {
    f.raw.close();
  }
});

test("private and unready media cannot be selected; revoked release may be deselected", async () => {
  const f = await fixture();
  try {
    await assert.rejects(select(f, "video"), (e) => e.code === "VIDEO_SELECTION_NOT_READY");
    ready(f, "video");
    f.raw
      .prepare(
        "UPDATE official_channel_media_playback SET playback_status='awaiting_private_archive' WHERE media_id='video'",
      )
      .run();
    await assert.rejects(select(f, "video"), (e) => e.code === "VIDEO_SELECTION_NOT_READY");
    f.raw
      .prepare(
        "UPDATE official_channel_media_playback SET playback_status='public_preview_ready' WHERE media_id='video'",
      )
      .run();
    await assert.rejects(select(f, "video"), (e) => e.code === "VIDEO_SELECTION_NOT_READY");
    f.raw
      .prepare(
        "UPDATE official_channel_media_playback SET playback_status='stream_ready' WHERE media_id='video'",
      )
      .run();
    await select(f, "video");
    f.raw
      .prepare(
        "UPDATE official_channel_media SET inclusion_status='included_private' WHERE id='video'",
      )
      .run();
    await select(f, "video", 1, "general", false);
    assert.equal((await f.helpers.getCategoryMap(f.channel)).video.showOnChannel, false);
  } finally {
    f.raw.close();
  }
});

test("stale selection and concurrent shelf changes roll back without evictions or audits", async () => {
  const f = await fixture();
  try {
    for (const id of ["s1", "s2", "s3", "s4"]) {
      ready(f, id);
      if (id !== "s4") await select(f, id);
    }
    const auditCount = f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n;
    f.race(() =>
      f.raw
        .prepare("UPDATE official_channel_video_details SET version=version+1 WHERE media_id='s1'")
        .run(),
    );
    await assert.rejects(select(f, "s4"), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    const map = await f.helpers.getCategoryMap(f.channel);
    assert.equal(map.s4, undefined);
    assert.equal(Object.values(map).filter((r) => r.showOnChannel).length, 3);
    assert.equal(
      f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n,
      auditCount,
    );
    await assert.rejects(select(f, "s1", 1), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    f.race(() =>
      f.raw
        .prepare(
          "UPDATE official_channel_media SET inclusion_status='included_private' WHERE id='s4'",
        )
        .run(),
    );
    await assert.rejects(select(f, "s4"), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    assert.equal((await f.helpers.getCategoryMap(f.channel)).s4, undefined);
  } finally {
    f.raw.close();
  }
});

test("eviction audit failure rolls back new selection and restores displaced film", async () => {
  const f = await fixture();
  try {
    for (const id of ["a1", "a2", "a3", "a4"]) {
      ready(f, id);
      if (id !== "a4") await select(f, id);
    }
    const before = await f.helpers.getCategoryMap(f.channel);
    const auditCount = f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n;
    f.raw.exec(
      "CREATE TRIGGER fail_eviction_audit BEFORE INSERT ON channel_audit_events WHEN NEW.action='channel_video.returned_to_library' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    );
    await assert.rejects(select(f, "a4"), /audit unavailable/);
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), before);
    assert.equal(
      f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n,
      auditCount,
    );
  } finally {
    f.raw.close();
  }
});

test("fresh GET is viewer scoped, returns default own private details and exact readiness", async () => {
  const f = await fixture();
  try {
    const route = await load(
      "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/library/route.ts",
      {
        ...f.deps,
        ...f.helpers,
        requireBrandChannel: async (_request, slug, role) => {
          assert.equal(slug, "pof-usa");
          assert.equal(role, "brand_viewer");
          return { channel: { id: f.channel } };
        },
      },
    );
    const get = (id) =>
      route.GET(f.request, { params: Promise.resolve({ slug: "pof-usa", mediaId: id }) });
    const fresh = await get("video");
    assert.equal(fresh.headers.get("cache-control"), "private, no-store");
    assert.deepEqual((await fresh.json()).videoDetails, {
      mediaId: "video",
      category: "general",
      videoFormat: "standard",
      shortFormEligible: false,
      version: 0,
      showOnChannel: false,
      selectedAt: null,
      standardSelectionReady: false,
      shortFormSelectionReady: false,
      selectionReady: false,
    });
    ready(f, "video");
    await select(f, "video", 0, "instructional");
    const selected = (await (await get("video")).json()).videoDetails;
    assert.equal(selected.version, 1);
    assert.equal(selected.showOnChannel, true);
    assert.equal(selected.selectionReady, true);
    for (const id of ["foreign", "image", "absent"]) {
      await assert.rejects(
        f.helpers.getVideoDetails(f.channel, id),
        (error) => error.code === "VIDEO_NOT_FOUND",
      );
    }
    const denied = await load(
      "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/library/route.ts",
      {
        requireBrandChannel: async () => ({ response: new Response("Forbidden", { status: 403 }) }),
        getVideoDetails: () => {
          throw Error("should not read");
        },
      },
    );
    assert.equal(
      (
        await denied.GET(f.request, {
          params: Promise.resolve({ slug: "other", mediaId: "video" }),
        })
      ).status,
      403,
    );
  } finally {
    f.raw.close();
  }
});

test("short-form classification requires trusted current-provider metadata and never publishes private media", async () => {
  const f = await fixture();
  try {
    const save = (version) =>
      f.helpers.saveCategory(f.channel, "video", "editor", f.request, {
        expectedVersion: version,
        category: "general",
        videoFormat: "short_form",
      });
    f.raw
      .prepare(
        "UPDATE official_channel_media SET width=1080,height=1920,duration_ms=12000,orientation='portrait' WHERE id='video'",
      )
      .run();
    await assert.rejects(save(0), (e) => e.code === "SHORT_FORM_NOT_ELIGIBLE");
    insert(f.raw, "media_assets", {
      id: "short_asset",
      organization_id: "org_tngo",
      kind: "video",
      status: "ready",
      video_provider: "cloudflare_stream",
      provider_asset_id: "current",
      stream_access_policy: "signed_required",
      filename: "video.mp4",
      mime_type: "video/mp4",
      created_by: "editor",
    });
    f.raw
      .prepare("UPDATE official_channel_media SET archive_asset_id='short_asset' WHERE id='video'")
      .run();
    insert(f.raw, "media_asset_video_metadata", {
      asset_id: "short_asset",
      organization_id: "org_tngo",
      provider_asset_id: "obsolete",
      width: 1080,
      height: 1920,
      duration_ms: 12000,
      verified_at: "now",
    });
    await assert.rejects(save(0), (e) => e.code === "SHORT_FORM_NOT_ELIGIBLE");
    f.raw.prepare("UPDATE media_asset_video_metadata SET provider_asset_id='current'").run();
    for (const [width, height, duration] of [
      [1920, 1080, 10000],
      [1080, 1920, 180001],
      [1000, 1920, 10000],
    ]) {
      f.raw
        .prepare("UPDATE media_asset_video_metadata SET width=?,height=?,duration_ms=?")
        .run(width, height, duration);
      await assert.rejects(save(0), (e) => e.code === "SHORT_FORM_NOT_ELIGIBLE");
    }
    f.raw
      .prepare("UPDATE media_asset_video_metadata SET width=1080,height=1920,duration_ms=180000")
      .run();
    const before = f.raw.prepare("SELECT * FROM official_channel_media WHERE id='video'").get();
    assert.equal((await save(0)).videoFormat, "short_form");
    assert.equal((await f.helpers.getVideoDetails(f.channel, "video")).shortFormEligible, true);
    assert.deepEqual(
      f.raw.prepare("SELECT * FROM official_channel_media WHERE id='video'").get(),
      before,
    );
    f.raw
      .prepare("UPDATE media_assets SET provider_asset_id='replacement' WHERE id='short_asset'")
      .run();
    assert.equal((await f.helpers.getVideoDetails(f.channel, "video")).shortFormEligible, false);
    await f.helpers.saveCategory(f.channel, "video", "editor", f.request, {
      expectedVersion: 1,
      category: "general",
      videoFormat: "standard",
    });
  } finally {
    f.raw.close();
  }
});

test("fourth short-form selection displaces only its oldest short-form, leaving long-form shelves intact", async () => {
  const f = await fixture();
  try {
    for (const id of ["f1", "f2", "f3", "i1", "i2", "i3"]) {
      ready(f, id);
      await select(f, id, 0, id.startsWith("i") ? "instructional" : "general");
    }
    for (const [index, id] of ["s1", "s2", "s3", "s4"].entries()) {
      ready(f, id);
      insert(f.raw, "media_asset_video_metadata", {
        asset_id: "asset_" + id,
        organization_id: "org_tngo",
        provider_asset_id: "provider_" + id,
        width: 1080,
        height: 1920,
        duration_ms: 30000,
        verified_at: "now",
      });
      shortPublication(f, id);
      const saved = await f.helpers.saveCategory(f.channel, id, "editor", f.request, {
        expectedVersion: 0,
        category: "general",
        videoFormat: "short_form",
        showOnChannel: true,
      });
      assert.deepEqual(saved.displacedMediaIds, index === 3 ? ["s1"] : []);
      f.raw
        .prepare("UPDATE official_channel_video_details SET selected_at=? WHERE media_id=?")
        .run(`2026-09-0${index + 1}T00:00:00Z`, id);
    }
    const map = await f.helpers.getCategoryMap(f.channel);
    assert.equal(Object.values(map).filter((v) => v.showOnChannel).length, 9);
    assert.equal(
      Object.values(map).filter((v) => v.showOnChannel && v.videoFormat === "short_form").length,
      3,
    );
    assert.equal(map.s1.showOnChannel, false);
    assert.equal(
      f.raw.prepare("SELECT inclusion_status FROM official_channel_media WHERE id='s1'").get()
        .inclusion_status,
      "included_public",
    );
  } finally {
    f.raw.close();
  }
});

function shortPublication(f, id, editorial = true) {
  f.raw
    .prepare(
      "UPDATE official_channel_media_playback SET playback_status='stream_ready',source_kind='cloudflare_stream' WHERE media_id=?",
    )
    .run(id);
  if (editorial) approveEditorial(f, id);
}
function approveEditorial(f, id, version = 1, title = "Approved " + id) {
  insert(f.raw, "official_channel_media_editorial_versions", {
    id: "editorial_" + id + "_" + version,
    media_id: id,
    version,
    curated_title: title,
    channel_section: "Films",
    card_artwork_path: "/brands/pof/media/test.png",
    status: "approved",
    approved_by: "owner",
    approved_at: "now",
  });
}
function shortReady(f, id, editorial = true) {
  ready(f, id);
  insert(f.raw, "media_asset_video_metadata", {
    asset_id: "asset_" + id,
    organization_id: "org_tngo",
    provider_asset_id: "provider_" + id,
    width: 1080,
    height: 1920,
    duration_ms: 30000,
    verified_at: "now",
  });
  shortPublication(f, id, editorial);
}
test("short-form without approved editorial cannot evict a visible selection; private classification remains available", async () => {
  const f = await fixture();
  const choose = (id, version = 0, showOnChannel = true) =>
    f.helpers.saveCategory(f.channel, id, "editor", f.request, {
      expectedVersion: version,
      category: "general",
      videoFormat: "short_form",
      showOnChannel,
    });
  try {
    for (const id of ["s1", "s2", "s3"]) {
      shortReady(f, id);
      await choose(id);
    }
    shortReady(f, "s4", false);
    const before = await f.helpers.getCategoryMap(f.channel);
    const release = f.raw.prepare("SELECT * FROM official_channel_media WHERE id='s4'").get();
    const auditCount = f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events").get().n;
    await assert.rejects(choose("s4"), (e) => e.code === "VIDEO_SELECTION_NOT_READY");
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), before);
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events").get().n, auditCount);
    const standard = await f.helpers.getVideoDetails(f.channel, "s4");
    assert.equal(standard.standardSelectionReady, true);
    assert.equal(standard.shortFormSelectionReady, false);
    await choose("s4", 0, false);
    assert.equal((await f.helpers.getVideoDetails(f.channel, "s4")).selectionReady, false);
    assert.deepEqual(
      f.raw.prepare("SELECT * FROM official_channel_media WHERE id='s4'").get(),
      release,
    );
    approveEditorial(f, "s4");
    assert.equal((await f.helpers.getVideoDetails(f.channel, "s4")).shortFormSelectionReady, true);
    f.race(() => approveEditorial(f, "s4", 2, "\t"));
    await assert.rejects(choose("s4", 1), (e) => e.code === "VIDEO_VERSION_CONFLICT");
    const after = await f.helpers.getCategoryMap(f.channel);
    assert.equal(after.s4.showOnChannel, false);
    assert.equal(after.s4.version, 1);
    assert.equal(Object.values(after).filter((item) => item.showOnChannel).length, 3);
    assert.equal((await f.helpers.getVideoDetails(f.channel, "s4")).shortFormSelectionReady, false);
    await assert.rejects(choose("s4", 1), (e) => e.code === "VIDEO_SELECTION_NOT_READY");
  } finally {
    f.raw.close();
  }
});

test("latest blank authorship disclosure blocks short-form selection without changing standard readiness", async () => {
  const f = await fixture();
  try {
    shortReady(f, "s1");
    const version =
      f.raw
        .prepare(
          "SELECT MAX(version) AS n FROM channel_relationship_disclosures WHERE channel_id=? AND disclosure_kind='official_channel_authorship'",
        )
        .get(f.channel).n + 1;
    insert(f.raw, "channel_relationship_disclosures", {
      id: "blank_latest",
      organization_id: "org_tngo",
      channel_id: f.channel,
      disclosure_kind: "official_channel_authorship",
      disclosure_text: "\t\r\n",
      version,
      status: "active",
    });
    const details = await f.helpers.getVideoDetails(f.channel, "s1");
    assert.equal(details.standardSelectionReady, true);
    assert.equal(details.shortFormSelectionReady, false);
    await assert.rejects(
      f.helpers.saveCategory(f.channel, "s1", "editor", f.request, {
        expectedVersion: 0,
        category: "general",
        videoFormat: "short_form",
        showOnChannel: true,
      }),
      (e) => e.code === "VIDEO_SELECTION_NOT_READY",
    );
    assert.equal((await f.helpers.getCategoryMap(f.channel)).s1, undefined);
  } finally {
    f.raw.close();
  }
});

async function capacity(f, plan = "premium") {
  if (
    !f.raw
      .prepare(
        "SELECT 1 FROM organization_memberships WHERE user_email='owner@fixture.test' AND organization_id='org_tngo'",
      )
      .get()
  )
    insert(f.raw, "organization_memberships", {
      id: "capacity-owner",
      organization_id: "org_tngo",
      user_email: "owner@fixture.test",
      role: "owner",
      status: "active",
    });
  const current = await f.deps.getBrandCapabilities(f.channel);
  return f.deps.setBrandCapabilities("pof-usa", "owner@fixture.test", f.request, {
    expectedVersion: current.version,
    plan,
    reason: "Owner approved test channel capacity",
  });
}
test("server-owned Premium allows twelve featured and twelve Product slots without releasing media", async () => {
  const f = await fixture();
  try {
    await capacity(f);
    for (const prefix of ["feature", "product"])
      for (let i = 0; i < 13; i++) {
        const id = prefix + "_" + String(i).padStart(2, "0");
        ready(f, id);
        const result = await select(f, id, 0, prefix === "product" ? "product" : "general");
        assert.equal(result.displacedMediaIds.length, i === 12 ? 1 : 0);
        f.raw
          .prepare("UPDATE official_channel_video_details SET selected_at=? WHERE media_id=?")
          .run("2026-09-" + String(i + 1).padStart(2, "0") + "T00:00:00Z", id);
      }
    const map = Object.values(await f.helpers.getCategoryMap(f.channel));
    assert.equal(
      map.filter((item) => item.showOnChannel && item.category === "general").length,
      12,
    );
    assert.equal(
      map.filter((item) => item.showOnChannel && item.category === "product").length,
      12,
    );
    assert.equal(
      f.raw.prepare("SELECT release_status FROM official_channel_media WHERE id='feature_00'").get()
        .release_status,
      "public_preview",
    );
  } finally {
    f.raw.close();
  }
});
test("client-supplied Premium flags cannot expand Standard selection capacity", async () => {
  const f = await fixture();
  try {
    for (const id of ["p1", "p2", "p3", "p4"]) {
      ready(f, id);
      await f.helpers.saveCategory(f.channel, id, "editor", f.request, {
        expectedVersion: 0,
        category: "product",
        showOnChannel: true,
        plan: "premium",
        productLimit: 12,
        featuredLimit: 12,
      });
    }
    assert.equal(
      Object.values(await f.helpers.getCategoryMap(f.channel)).filter((row) => row.showOnChannel)
        .length,
      3,
    );
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM brand_capabilities").get().n, 0);
  } finally {
    f.raw.close();
  }
});
test("tier change during selection rolls back the write and eviction audit", async () => {
  const f = await fixture();
  try {
    await capacity(f);
    for (let i = 0; i < 4; i++) {
      ready(f, "race" + i);
      if (i < 3) await select(f, "race" + i);
    }
    const before = await f.helpers.getCategoryMap(f.channel),
      audits = f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events").get().n;
    f.race(() => f.raw.exec("UPDATE brand_capabilities SET plan='standard',version=version+1"));
    await assert.rejects(select(f, "race3"), (error) => error.code === "VIDEO_VERSION_CONFLICT");
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), before);
    assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM channel_audit_events").get().n, audits);
  } finally {
    f.raw.close();
  }
});
test("downgrade retains both shelves and explicit edits trim only the selected shelf", async () => {
  const f = await fixture();
  try {
    await capacity(f);
    for (const prefix of ["f", "p"])
      for (let i = 0; i < 5; i++) {
        const id = prefix + i;
        ready(f, id);
        await select(f, id, 0, prefix === "p" ? "product" : "general");
      }
    const before = await f.helpers.getCategoryMap(f.channel);
    await capacity(f, "standard");
    assert.deepEqual(await f.helpers.getCategoryMap(f.channel), before);
    ready(f, "next");
    await select(f, "next");
    const map = Object.values(await f.helpers.getCategoryMap(f.channel));
    assert.equal(map.filter((row) => row.showOnChannel && row.category === "general").length, 3);
    assert.equal(map.filter((row) => row.showOnChannel && row.category === "product").length, 5);
  } finally {
    f.raw.close();
  }
});
