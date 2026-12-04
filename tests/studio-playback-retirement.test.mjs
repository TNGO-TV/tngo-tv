import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { insert } from "./helpers/studios-fixture.mjs";

test("0210 retires the old Studio catalogue check and resets only static playback", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON");
  const directory = new URL("../drizzle/", import.meta.url);
  const migration = "0210_retire_studio_playback_check.sql";
  for (const file of (await readdir(directory))
    .filter((f) => /^\d{4}_.*\.sql$/.test(f) && f < migration)
    .sort()) {
    db.exec(await readFile(new URL(file, directory), "utf8"));
    if (file.startsWith("0000_"))
      insert(db, "organizations", { id: "org_tngo", slug: "tngo", kind: "platform" });
  }
  const legacy = [
    [
      "programmes",
      "programme_system_test",
      { channel_id: "channel_academy", slug: "tngo-playback-system-test", status: "published" },
    ],
    [
      "episodes",
      "episode_system_test",
      {
        programme_id: "programme_system_test",
        status: "published",
        published_revision_id: "revision_system_test_episode_1",
      },
    ],
    ["media_assets", "asset_system_test", { kind: "video_master", status: "ready" }],
    [
      "media_bindings",
      "binding_system_test_primary",
      { asset_id: "asset_system_test", episode_id: "episode_system_test", role: "primary_video" },
    ],
    [
      "content_revisions",
      "revision_system_test_episode_1",
      {
        subject_id: "episode_system_test",
        subject_type: "episode",
        snapshot_json: "{}",
        status: "approved",
      },
    ],
    [
      "editorial_decisions",
      "decision_system_test_episode_1",
      { revision_id: "revision_system_test_episode_1", decision: "approved" },
    ],
    [
      "outbox_events",
      "outbox_system_test_ready",
      { aggregate_id: "episode_system_test", aggregate_type: "episode", payload_json: "{}" },
    ],
  ];
  for (const [table, id, fields] of legacy)
    insert(db, table, { id, organization_id: "org_tngo", ...fields });
  insert(db, "programmes", {
    id: "keep_system_test_notes",
    organization_id: "org_tngo",
    channel_id: "channel_academy",
    slug: "keep",
    status: "published",
  });

  for (const kind of ["public_site_asset", "owner_only_site_asset", "cloudflare_stream"]) {
    insert(db, "official_channel_media", {
      id: kind,
      organization_id: "org_tngo",
      channel_id: "channel_academy",
      source_file_id: kind,
      media_kind: "video",
    });
    insert(db, "official_channel_media_playback", {
      media_id: kind,
      source_kind: kind,
      playback_status: "ready",
      preview_path: kind === "cloudflare_stream" ? null : "/obsolete.mp4",
      version: 3,
    });
  }
  const sql = await readFile(new URL(migration, directory), "utf8");
  db.exec(sql);
  for (const [table, id] of legacy)
    assert.equal(db.prepare(`SELECT id FROM ${table} WHERE id=?`).get(id), undefined, id);
  assert.ok(db.prepare("SELECT 1 FROM programmes WHERE id='keep_system_test_notes'").get());
  const playback = db.prepare(
    "SELECT source_kind, playback_status, preview_path, version FROM official_channel_media_playback WHERE media_id=?",
  );
  for (const kind of ["public_site_asset", "owner_only_site_asset"])
    assert.deepEqual(
      { ...playback.get(kind) },
      {
        source_kind: "none",
        playback_status: "awaiting_private_archive",
        preview_path: null,
        version: 4,
      },
    );
  assert.deepEqual(
    { ...playback.get("cloudflare_stream") },
    { source_kind: "cloudflare_stream", playback_status: "ready", preview_path: null, version: 3 },
  );
  db.exec(sql);
  assert.equal(db.prepare("SELECT changes() AS changed").get().changed, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});
