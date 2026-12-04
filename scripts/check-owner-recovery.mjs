import { createWorker, scriptManifest, textBindings } from "../tests/support/miniflare.mjs";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const compilation = await build({
  stdin: {
    contents:
      "import {ownerBackup} from './worker/owner-backup';export default {fetch:ownerBackup}",
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: "esm",
  write: false,
});
const token = "4".repeat(64);
const runtime = createWorker({
  manifest: scriptManifest(compilation.outputFiles[0].text),
  compatibilityDate: "2026-05-22",
  env: {
    DB: { type: "d1", id: "DB" },
    BUCKET: { type: "r2", name: "BUCKET" },
    ...textBindings({
      TNGO_BACKUP_ENABLED: "true",
      TNGO_BACKUP_SHA256: createHash("sha256").update(token).digest("hex"),
      TNGO_BACKUP_UNTIL: String(Date.now() + 600000),
    }),
  },
});
try {
  const db = await runtime.getD1Database("DB");
  await db.exec(
    "CREATE TABLE edge(id INTEGER PRIMARY KEY AUTOINCREMENT,n INTEGER,b BLOB,txt TEXT,g TEXT GENERATED ALWAYS AS(txt||'!') STORED);INSERT INTO edge(id,n,b,txt) VALUES(71,9223372036854775807,X'00FF','fixture')",
  );
  for (let i = 0; i < 30; i++)
    await db.exec(
      "CREATE TABLE wide" +
        i +
        "(" +
        Array.from({ length: 45 }, (_, j) => "c" + j + " TEXT").join(",") +
        ")",
    );
  await db.prepare("INSERT INTO edge(txt) VALUES(?)").bind("x".repeat(300000)).run();
  await db.exec("ANALYZE");
  const call = (body) =>
    runtime.dispatchFetch("https://fixture.invalid/api/internal/owner-backup", {
      method: "POST",
      headers: { "x-owner-backup-token": token },
      body: JSON.stringify(body),
    });
  const response = await call({ action: "database" });
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.equal(snapshot.tables.length, 32);
  const directory = mkdtempSync(join(tmpdir(), "tngo-recovery-fixture-"));
  writeFileSync(join(directory, "snapshot.json"), JSON.stringify(snapshot));
  execFileSync(
    "python3",
    [
      "-c",
      "import importlib.util,json,sys;from pathlib import Path;s=importlib.util.spec_from_file_location('recovery','scripts/capture-owner-recovery.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);p=Path(sys.argv[1]);print(m.restore_database(json.loads((p/'snapshot.json').read_text()),p/'restored.sqlite'))",
      directory,
    ],
    { stdio: "inherit" },
  );
  const bucket = await runtime.getR2Bucket("BUCKET");
  await bucket.put("test/item", new Uint8Array([0, 255, 9]), {
    customMetadata: { purpose: "fixture" },
    httpMetadata: { contentType: "application/test" },
  });
  const list = await (await call({ action: "objects" })).json();
  const object = list.objects[0];
  assert.equal(object.customMetadata.purpose, "fixture");
  assert.equal(object.httpMetadata.contentType, "application/test");
  const file = await call({
    action: "object",
    key: object.key,
    etag: object.etag,
    version: object.version,
  });
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [0, 255, 9]);
  const part = await call({
    action: "object",
    key: object.key,
    etag: object.etag,
    version: object.version,
    offset: 1,
    length: 2,
  });
  assert.equal(part.headers.get("x-backup-offset"), "1");
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [255, 9]);
  console.log("TNGO D1 wide-schema/Python restore and R2 bytes/metadata PASS");
} finally {
  await runtime.dispose();
}
