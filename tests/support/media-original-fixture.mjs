import { transpileFixture } from "./fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import ts from "typescript";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
export async function load(file, deps = {}, sourceRoot = root) {
  const source = await readFile(path.join(sourceRoot, file), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__original_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
export class InputError extends Error {
  constructor(code, message, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
export const digest = async (bytes) =>
  createHash("sha256")
    .update(typeof bytes === "string" ? bytes : Buffer.from(bytes))
    .digest("hex");
export const scope = {
  organizationId: "org_tngo",
  kind: "channel",
  id: "channel_fixture",
  actor: "owner@example.com",
};
export const input = {
  filename: "original.mp4",
  mimeType: "video/mp4",
  byteSize: 15,
  clientFingerprintSha256: "a".repeat(64),
};
export function partRequest(bytes) {
  return new Request("https://tngo.tv/api/studio/originals/test", {
    method: "PUT",
    headers: { "content-length": String(bytes.byteLength) },
    body: bytes,
  });
}
export async function fixture({ sourceRoot = root } = {}) {
  const sourceLoad = (file, deps = {}) => load(file, deps, sourceRoot);
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(path.join(sourceRoot, "drizzle")))
    .filter((n) => /^\d.*\.sql$/.test(n))
    .sort())
    raw.exec(await readFile(path.join(sourceRoot, "drizzle", file), "utf8"));
  raw.exec(
    "INSERT INTO organizations(id,slug,name,kind)VALUES('org_tngo','tngo','TNGO','platform'),('org_other','other','Other','platform')",
  );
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
      // Like D1, count rows written by triggers too (watch_revision_* bumps another table).
      const total = () => Number(raw.prepare("SELECT total_changes() AS n").get().n);
      const before = total();
      const meta = raw.prepare(this.sql).run(...this.args);
      return { meta: { ...meta, changes: total() - before } };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const result = [];
        for (const s of statements) result.push(await s.run());
        raw.exec("COMMIT");
        return result;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  let creates = 0,
    completes = 0,
    corrupt = false,
    failCreate = false;
  const objects = new Map(),
    uploads = new Map();
  const bucket = {
    async createMultipartUpload(key, options) {
      creates++;
      if (failCreate) throw Error("ambiguous storage failure");
      const id = crypto.randomUUID();
      uploads.set(id, { key, options, parts: new Map() });
      return { uploadId: id };
    },
    resumeMultipartUpload(key, id) {
      const u = uploads.get(id);
      assert.ok(u);
      assert.equal(u.key, key);
      return {
        async uploadPart(n, bytes) {
          const data = Buffer.from(bytes);
          u.parts.set(n, data);
          return { etag: createHash("md5").update(data).digest("hex") };
        },
        async complete(parts) {
          completes++;
          const bytes = Buffer.concat(parts.map((p) => u.parts.get(p.partNumber)));
          const obj = {
            key,
            size: bytes.length,
            etag: createHash("md5").update(bytes).digest("hex"),
            customMetadata: u.options.customMetadata,
            bytes,
          };
          objects.set(key, obj);
          // Like R2, the completion reply carries no customMetadata.
          return { ...obj, customMetadata: undefined };
        },
      };
    },
    async head(key) {
      return objects.get(key) ?? null;
    },
    async get(key, options = {}) {
      const obj = objects.get(key);
      if (!obj) return null;
      if (options.onlyIf?.etagMatches && options.onlyIf.etagMatches !== obj.etag) return { ...obj };
      let bytes = options.range
        ? obj.bytes.subarray(options.range.offset, options.range.offset + options.range.length)
        : obj.bytes;
      if (corrupt) bytes = Buffer.alloc(bytes.length, 9);
      return {
        ...obj,
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(bytes));
            controller.close();
          },
        }),
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        },
      };
    },
  };
  const service = await sourceLoad("lib/server/media-originals.ts", {
    getD1: () => db,
    getMediaBucket: () => bucket,
    sha256Hex: digest,
    BrandStudioInputError: InputError,
    ...(await sourceLoad("lib/domain/media-intake.ts")),
  });
  return {
    load: sourceLoad,
    raw,
    db,
    bucket,
    objects,
    service,
    counts: () => ({ creates, completes }),
    corrupt: () => {
      corrupt = true;
    },
    failCreate: () => {
      failCreate = true;
    },
  };
}
export async function retained(
  f,
  { bytes = Buffer.from("original fixture"), target = scope, key = crypto.randomUUID() } = {},
) {
  const started = await f.service.startOriginal(target, { ...input, byteSize: bytes.length }, key);
  for (let n = 1; n <= started.totalParts; n++)
    await f.service.uploadOriginalPart(
      started.id,
      target,
      n,
      partRequest(bytes.subarray((n - 1) * started.partSize, n * started.partSize)),
    );
  let result = started;
  while (result.status !== "verified") result = await f.service.verifyOriginal(started.id, target);
  return result;
}
