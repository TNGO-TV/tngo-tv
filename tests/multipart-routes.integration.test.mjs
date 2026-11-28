import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

class Statement {
  constructor(raw, sql, args = []) {
    this.raw = raw;
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Statement(this.raw, this.sql, args);
  }
  async run() {
    return { meta: { changes: Number(this.raw.prepare(this.sql).run(...this.args).changes) } };
  }
  async first() {
    return this.raw.prepare(this.sql).get(...this.args) ?? null;
  }
  async all() {
    return { results: this.raw.prepare(this.sql).all(...this.args) };
  }
}
class D1 {
  constructor(raw) {
    this.raw = raw;
  }
  prepare(sql) {
    return new Statement(this.raw, sql);
  }
  async batch(statements) {
    this.raw.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const s of statements) results.push(await s.run());
      this.raw.exec("COMMIT");
      return results;
    } catch (error) {
      this.raw.exec("ROLLBACK");
      throw error;
    }
  }
}
async function load(relative, dependencies) {
  const source = await readFile(new URL(`../${relative}`, import.meta.url), "utf8");
  const sourceFile = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
  let body = "";
  for (const node of sourceFile.statements)
    if (!ts.isImportDeclaration(node)) body += node.getFullText(sourceFile);
  const key = `__recovery_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = transpileFixture(
    `const { ${Object.keys(dependencies).join(", ")} } = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
async function database() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((f) => /^\d+.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  }
  const db = new D1(raw);
  insert(raw, "organizations", { id: "org_tngo", slug: "tngo", name: "TNGO", kind: "platform" });
  insert(raw, "channels", {
    id: "channel_test",
    organization_id: "org_tngo",
    slug: "test",
    name: "Test",
    channel_type: "manufacturer",
  });
  return db;
}
function insert(raw, table, values) {
  const data = { ...values };
  for (const column of raw.prepare(`PRAGMA table_info(${table})`).all()) {
    if (column.notnull && column.dflt_value === null && !(column.name in data))
      data[column.name] = column.type.toLowerCase() === "integer" ? 0 : "";
  }
  raw
    .prepare(
      `INSERT INTO ${table} (${Object.keys(data).join(",")}) VALUES (${Object.keys(data)
        .map(() => "?")
        .join(",")})`,
    )
    .run(...Object.values(data));
}

const domain = await load("lib/domain/media-intake.ts", {});
async function harness(t, { uploadPart, abort } = {}) {
  const db = await database();
  t.after(() => db.raw.close());
  insert(db.raw, "media_assets", {
    id: "asset_test",
    organization_id: "org_tngo",
    kind: "video_master",
    status: "uploading",
    archive_provider: "r2_owned",
  });
  insert(db.raw, "media_uploads", {
    id: "upload_test",
    organization_id: "org_tngo",
    channel_id: "channel_test",
    asset_id: "asset_test",
    status: "initiated",
    provider_upload_id: "multipart_test",
    storage_key: "private/test",
    byte_size: 4,
    part_size: 4,
    total_parts: 1,
    expires_at: "2099-01-01T00:00:00.000Z",
    model_names_json: "[]",
  });
  let calls = 0;
  const deps = {
    ...domain,
    getD1: () => db,
    sha256Hex: async (b) => Buffer.from(await crypto.subtle.digest("SHA-256", b)).toString("hex"),
    requestId: () => "test-request",
    apiError: (error, message, status = 400) => Response.json({ error, message }, { status }),
    requireBrandMediaUpload: async (req, id, role, options) => {
      if (req.method !== "GET") {
        assert.equal(role, "brand_editor");
        assert.equal(options.sameOrigin, true);
      }
      if (
        req.headers.get("x-test-role") !== "editor" ||
        (options?.sameOrigin && req.headers.get("origin") !== "https://tngo.tv")
      )
        return { response: new Response(null, { status: 403 }) };
      return {
        principal: {
          actor: "editor@test",
          organizationId: req.headers.get("x-test-org") || "org_tngo",
        },
      };
    },
    getMediaBucket: () => ({
      resumeMultipartUpload: (key, id) => {
        assert.equal(key, "private/test");
        assert.equal(id, "multipart_test");
        return {
          uploadPart: async (n, b) => {
            calls++;
            return uploadPart ? uploadPart(db, n, b) : { etag: "part-etag" };
          },
          abort: async () => {
            calls++;
            if (abort) await abort(db);
          },
        };
      },
    }),
  };
  const part = await load(
    "app/api/studio/media-uploads/[uploadId]/parts/[partNumber]/route.ts",
    deps,
  );
  const detail = await load("app/api/studio/media-uploads/[uploadId]/route.ts", deps);
  function request(method, body, headers = {}) {
    return new Request("https://tngo.tv/api/studio/media-uploads/upload_test", {
      method,
      headers: {
        "x-test-role": "editor",
        origin: "https://tngo.tv",
        ...(body ? { "content-length": String(body.length) } : {}),
        ...headers,
      },
      ...(body ? { body } : {}),
    });
  }
  const context = { params: Promise.resolve({ uploadId: "upload_test" }) };
  return {
    db,
    calls: () => calls,
    put: (n = "1", body = "abcd", headers = {}) =>
      part.PUT(request("PUT", body, headers), {
        params: Promise.resolve({ uploadId: "upload_test", partNumber: n }),
      }),
    get: (headers = {}) => detail.GET(request("GET", null, headers), context),
    cancel: (headers = {}) => detail.DELETE(request("DELETE", null, headers), context),
  };
}
test("multipart routes deny scope/origin, invalid parts and expired or aborted uploads", async (t) => {
  const h = await harness(t);
  for (const headers of [{ "x-test-role": "viewer" }, { origin: "https://attacker.example" }]) {
    assert.equal((await h.put("1", "abcd", headers)).status, 403);
    assert.equal((await h.cancel(headers)).status, 403);
  }
  assert.equal((await h.get({ "x-test-role": "viewer" })).status, 403);
  for (const call of [
    () => h.put("1", "abcd", { "x-test-org": "org_other" }),
    () => h.get({ "x-test-org": "org_other" }),
    () => h.cancel({ "x-test-org": "org_other" }),
  ])
    assert.equal((await call()).status, 404);
  for (const n of ["0", "-1", "1.5", "no", "2"]) assert.equal((await h.put(n)).status, 400);
  assert.equal((await h.put("1", "abc")).status, 400);
  assert.equal((await h.put("1", "abc", { "content-length": "4" })).status, 400);
  h.db.raw.exec("UPDATE media_uploads SET expires_at='2000-01-01'");
  assert.equal((await h.put()).status, 410);
  h.db.raw.exec("UPDATE media_uploads SET status='aborted'");
  assert.equal((await h.put()).status, 409);
  assert.equal(h.calls(), 0);
});
test("part acknowledgement replay and upload detail preserve checksums without exposing storage handles", async (t) => {
  const h = await harness(t);
  assert.equal((await h.put()).status, 201);
  const replay = await h.put();
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).replayed, true);
  assert.equal((await h.put("1", "wxyz")).status, 409);
  assert.equal(h.calls(), 1);
  const response = await h.get();
  assert.equal(response.headers.get("cache-control"), "no-store");
  const body = await response.json();
  assert.equal(body.upload.uploadedBytes, 4);
  assert.equal(body.upload.uploadedParts.length, 1);
  assert.doesNotMatch(
    JSON.stringify(body),
    /private\/test|multipart_test|part-etag|activePartClaim/,
  );
  assert.equal(h.db.raw.prepare("SELECT status FROM media_assets").get().status, "uploading");
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM outbox_events").get().n, 0);
});
test("provider part failure releases its own claim and permits retry", async (t) => {
  let fail = true;
  const h = await harness(t, {
    uploadPart: async () => {
      if (fail) throw Error("fixture-unavailable");
      return { etag: "retry-etag" };
    },
  });
  await assert.rejects(h.put(), /fixture-unavailable/);
  assert.equal(
    h.db.raw.prepare("SELECT active_part_claim FROM media_uploads").get().active_part_claim,
    null,
  );
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM media_upload_parts").get().n, 0);
  fail = false;
  assert.equal((await h.put()).status, 201);
});
test("part transfer with a replaced lease cannot record accepted bytes", async (t) => {
  const h = await harness(t, {
    uploadPart: async (db) => {
      db.raw.exec("UPDATE media_uploads SET active_part_claim='replacement'");
      return { etag: "late-etag" };
    },
  });
  assert.equal((await h.put()).status, 409);
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM media_upload_parts").get().n, 0);
});
test("part finalization checks the lease inside its atomic batch", async (t) => {
  const h = await harness(t);
  const original = h.db.batch.bind(h.db);
  h.db.batch = async (statements) => {
    h.db.raw.exec("UPDATE media_uploads SET active_part_claim='replacement',status='aborting'");
    return original(statements);
  };
  assert.equal((await h.put()).status, 409);
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM media_upload_parts").get().n, 0);
  const upload = h.db.raw
    .prepare("SELECT status,uploaded_bytes,active_part_claim FROM media_uploads")
    .get();
  assert.equal(upload.status, "aborting");
  assert.equal(upload.uploaded_bytes, 0);
  assert.equal(upload.active_part_claim, "replacement");
});
test("cancel handles missing multipart sessions and does not accept later parts", async (t) => {
  const h = await harness(t, {
    abort: async () => {
      throw Object.assign(Error("missing"), { name: "NoSuchUpload" });
    },
  });
  assert.equal((await h.cancel()).status, 204);
  assert.equal((await h.put()).status, 409);
  assert.equal(h.db.raw.prepare("SELECT status FROM media_assets").get().status, "upload_aborted");
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM audit_events").get().n, 1);
});
test("cancel finalization cannot alter an asset or emit events after losing its lease", async (t) => {
  const h = await harness(t);
  const original = h.db.batch.bind(h.db);
  h.db.batch = async (statements) => {
    h.db.raw.exec("UPDATE media_uploads SET active_part_claim='replacement'");
    return original(statements);
  };
  assert.equal((await h.cancel()).status, 409);
  assert.equal(h.db.raw.prepare("SELECT status FROM media_assets").get().status, "uploading");
  for (const table of ["audit_events", "media_asset_events", "outbox_events"])
    assert.equal(h.db.raw.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0);
});

test("part recording rolls back on database failure and a retry records the bytes once", async (t) => {
  const h = await harness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_part BEFORE INSERT ON media_upload_parts BEGIN SELECT RAISE(ABORT,'fixture part write failure'); END",
  );
  await assert.rejects(h.put(), /fixture part write failure/);
  assert.equal(
    h.db.raw.prepare("SELECT uploaded_bytes,active_part_claim FROM media_uploads").get()
      .uploaded_bytes,
    0,
  );
  assert.equal(
    h.db.raw.prepare("SELECT active_part_claim FROM media_uploads").get().active_part_claim,
    null,
  );
  h.db.raw.exec("DROP TRIGGER reject_part");
  assert.equal((await h.put()).status, 201);
  assert.equal(h.db.raw.prepare("SELECT COUNT(*) n FROM media_upload_parts").get().n, 1);
});
test("cancellation provider failure releases its claim for retry", async (t) => {
  let fail = true;
  const h = await harness(t, {
    abort: async () => {
      if (fail) throw Error("fixture abort failure");
    },
  });
  await assert.rejects(h.cancel(), /fixture abort failure/);
  assert.equal(h.db.raw.prepare("SELECT status FROM media_uploads").get().status, "uploading");
  assert.equal(
    h.db.raw.prepare("SELECT active_part_claim FROM media_uploads").get().active_part_claim,
    null,
  );
  fail = false;
  assert.equal((await h.cancel()).status, 204);
});
test("cancellation audit failure rolls back asset and event writes", async (t) => {
  const h = await harness(t);
  h.db.raw.exec(
    "CREATE TRIGGER reject_abort_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  await assert.rejects(h.cancel(), /fixture audit failure/);
  assert.equal(h.db.raw.prepare("SELECT status FROM media_assets").get().status, "uploading");
  assert.equal(h.db.raw.prepare("SELECT status FROM media_uploads").get().status, "aborting");
  for (const table of ["media_asset_events", "audit_events", "outbox_events"])
    assert.equal(h.db.raw.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0);
});
