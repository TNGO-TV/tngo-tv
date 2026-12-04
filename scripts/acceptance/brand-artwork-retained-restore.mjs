import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import sharp from "sharp";
import { channelPortalAcceptanceFixture } from "../../tests/helpers/channel-portal-acceptance-fixture.mjs";
const root = resolve(".sites-runtime"),
  output = resolve(process.argv[2] ?? ".sites-runtime/brand-artwork-retained-restore-20261008");
assert.ok(
  relative(root, output) && !relative(root, output).startsWith(".."),
  "Output must be inside .sites-runtime",
);
await mkdir(output, { recursive: false });
const f = await channelPortalAcceptanceFixture();
try {
  f.setIdentity("editor");
  const bytes = await sharp({
    create: {
      width: 1800,
      height: 600,
      channels: 4,
      background: { r: 12, g: 24, b: 36, alpha: 0 },
    },
  })
    .png()
    .toBuffer();
  const request = () => {
    const form = new FormData();
    form.set("slot", "logo_on_dark");
    form.set("expectedVersion", "0");
    form.set("altText", "Synthetic private retention acceptance");
    form.set("file", new File([bytes], "fixture.png", { type: "image/png" }));
    return new Request(
      "http://fixture.test/api/brand-studio/channels/" + f.slugs.brand + "/artwork",
      { method: "POST", headers: { origin: "http://fixture.test" }, body: form },
    );
  };
  const uploaded = await f.dispatch(request());
  assert.equal(uploaded.status, 201);
  const accepted = await uploaded.json();
  const [key, object] = [...f.artworkObjects][0];
  await writeFile(resolve(output, "original.png"), object.bytes, { flag: "wx" });
  await writeFile(
    resolve(output, "object-metadata.json"),
    JSON.stringify(
      { key, httpEtag: object.httpEtag, customMetadata: object.customMetadata },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  const backupFile = resolve(output, "fixture.sqlite");
  f.raw.prepare("VACUUM INTO ?").run(backupFile);
  const backup = new DatabaseSync(backupFile, { readOnly: true });
  let persisted;
  try {
    assert.equal(backup.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
    persisted = backup
      .prepare("SELECT * FROM media_assets WHERE id=?")
      .get(accepted.artwork.assetId);
  } finally {
    backup.close();
  }
  assert.ok(persisted);
  f.artworkObjects.clear();
  const preview = () =>
    f.dispatch(f.request("/api/brand-studio/channels/" + f.slugs.brand + "/artwork/logo_on_dark"));
  assert.equal((await preview()).status, 503);
  const saved = JSON.parse(await readFile(resolve(output, "object-metadata.json"), "utf8")),
    restored = await readFile(resolve(output, "original.png"));
  assert.equal(await f.deps.sha256Hex(restored), persisted.sha256);
  assert.equal(restored.length, persisted.byte_size);
  assert.equal(saved.key, persisted.storage_key);
  f.artworkObjects.set(saved.key, {
    bytes: Uint8Array.from(restored),
    httpEtag: saved.httpEtag,
    customMetadata: saved.customMetadata,
  });
  const response = await preview();
  assert.equal(response.status, 200);
  const delivered = Buffer.from(await response.arrayBuffer());
  assert.deepEqual(delivered, bytes);
  const decoded = await sharp(delivered).raw().toBuffer({ resolveWithObject: true });
  assert.equal(decoded.info.width, 1800);
  assert.equal(decoded.info.height, 600);
  const before = f.raw.prepare("SELECT count(*) n FROM channel_audit_events").get().n;
  const retry = await f.dispatch(request());
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).replayed, true);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM channel_audit_events").get().n, before);
  assert.equal(f.artworkObjects.size, 1);
  const result = {
    passed: true,
    scope:
      "Isolated real upload/private preview/replay handlers, SQLite metadata snapshot and disk-restored exact PNG plus metadata; object storage and identity are fixture adapters.",
    limitations:
      "Not remote R2 restore, hosted durability, browser acceptance, live publication or complete database disaster recovery.",
    sha256: persisted.sha256,
    bytes: restored.length,
    decoded: {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: decoded.info.channels,
    },
    sqliteIntegrity: "ok",
    missingOriginalStatus: 503,
    restoredPreviewStatus: 200,
    exactRetryStatus: 200,
    extraAuditEvents: 0,
  };
  await writeFile(resolve(output, "result.json"), JSON.stringify(result, null, 2) + "\n", {
    flag: "wx",
  });
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} finally {
  f.close();
}
