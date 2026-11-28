import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
export async function capturedBroadcastBackup(f) {
  const directory = path.join(f.directory, "captured-backup");
  await mkdir(directory, { mode: 0o700 });
  const tables = [
    "broadcast_events",
    "broadcast_operation_claims",
    "broadcast_capture_sessions",
    "broadcast_capture_receipts",
  ];
  const snapshot = {
    tables: tables.map((name) => {
      const statement = f.raw.prepare("SELECT * FROM " + name),
        columns = statement.columns().map((c) => ({ name: c.name, hidden: 0 }));
      return {
        name,
        rowid: null,
        columns,
        rows: statement
          .all()
          .map((row) =>
            columns.map((c) =>
              row[c.name] === null
                ? ["null", null]
                : typeof row[c.name] === "number"
                  ? ["integer", String(row[c.name])]
                  : ["text", row[c.name]],
            ),
          ),
      };
    }),
  };
  const manifest = [];
  let index = 0;
  for (const [key, bytes] of f.objects) {
    const file = String(index++) + ".bin";
    await writeFile(path.join(directory, file), bytes, { mode: 0o600 });
    manifest.push({
      metadata: f.objectMetadata.get(key),
      file,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  await writeFile(path.join(directory, "database.json"), JSON.stringify(snapshot), { mode: 0o600 });
  await writeFile(path.join(directory, "objects.json"), JSON.stringify(manifest), { mode: 0o600 });
  return { directory, snapshot, manifest };
}
export const broadcastBackupPython = `import importlib.util,json,sys,copy,hashlib
from pathlib import Path
spec=importlib.util.spec_from_file_location('recovery','scripts/capture-owner-recovery.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
source=Path(sys.argv[1]);snapshot=json.loads((source/'database.json').read_text());manifest=json.loads((source/'objects.json').read_text())
`;
export function verifyCapturedBroadcastBackup(directory) {
  const result = spawnSync(
    "python3",
    [
      "-B",
      "-c",
      broadcastBackupPython +
        "print(json.dumps(m.verify_original_custody(snapshot,manifest,source)))",
      directory,
    ],
    { encoding: "utf8", maxBuffer: 1024 * 1024 },
  );
  if (result.status !== 0) throw Error(result.stderr);
  return JSON.parse(result.stdout);
}
