import { dirname } from "node:path";
import assert from "node:assert/strict";
import { createWorker, scriptManifest } from "../tests/support/miniflare.mjs";

// Run separately so an unavailable workerd startup has a hard process deadline.
// The caller has already checked the generated, secret-free local configuration.
const [directory, identity, compatibilityDate] = process.argv.slice(2);
assert(directory && identity === "00000000-0000-4000-8000-000000000000");
const runtime = createWorker(
  {
    manifest: scriptManifest('export default { fetch() { return new Response("local"); } }'),
    compatibilityDate,
    env: { DB: { type: "d1", id: identity } },
  },
  { resourcePersistencePath: dirname(directory) },
);
try {
  const database = await runtime.getD1Database("DB");
  await database.prepare("CREATE TABLE fixture_check_local_identity (id INTEGER)").run();
} finally {
  await runtime.dispose();
}
