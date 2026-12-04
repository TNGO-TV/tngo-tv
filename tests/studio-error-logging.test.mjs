import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
import { calls } from "./support/log-stub.mjs";

function apiError(code, message, status) {
  return Response.json({ code, message }, { status });
}

test("Studio keeps the original operational error and request while returning a safe calendar response", async () => {
  const error = new TypeError("calendar storage failed");
  const route = await loadD1Module("app/api/studio/calendar/route.ts", {
    requireStudioOwner: async () => ({ actor: "owner" }),
    listCalendarEvents: async () => {
      throw error;
    },
    apiError,
  });
  const request = new Request("https://tngo.tv/api/studio/calendar");
  const start = calls.length;
  const response = await route.GET(request);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /storage failed/);
  assert.deepEqual(calls.slice(start), [
    { method: "logError", scope: "studio.calendar.get", error, context: { request, status: 503 } },
  ]);
  assert.equal(calls[start].error, error);
});

test("Social records unexpected failures but skips validation and cancellations", async () => {
  class SocialError extends Error {
    constructor(status) {
      super("Invalid action");
      this.code = "INVALID";
      this.status = status;
    }
  }
  const { socialReply } = await loadD1Module("lib/server/social-http.ts", { SocialError });
  const start = calls.length;
  const request = new Request("https://tngo.tv/api/social/me");
  for (const [error, status] of [
    [new SocialError(400), 400],
    [new DOMException("Cancelled", "AbortError"), 503],
  ]) {
    const response = await socialReply(
      async () => {
        throw error;
      },
      200,
      request,
    );
    assert.equal(response.status, status);
  }
  const cause = new Error("Storage unavailable");
  const cancelled = new Request(request, { signal: AbortSignal.abort() });
  await socialReply(
    async () => {
      throw cause;
    },
    200,
    cancelled,
  );
  assert.equal(calls.length, start);
  await socialReply(
    async () => {
      throw cause;
    },
    200,
    request,
  );
  assert.deepEqual(calls.slice(start), [
    {
      method: "logError",
      scope: "public.social.request",
      error: cause,
      context: { request, status: 503 },
    },
  ]);
});

test("a failed Academy provider inspection supplies the upload ID with the caught error", async (t) => {
  const { db } = await d1Fixture(t);
  const cause = new TypeError("Provider connection failed");
  const { inspectAcademyReservation } = await loadD1Module("lib/server/academy-media.ts", {
    getD1: () => db,
    findExistingStreamVideo: async () => {
      throw cause;
    },
  });
  const uploadId = "upload_" + crypto.randomUUID();
  const start = calls.length;
  const result = await inspectAcademyReservation({
    id: uploadId,
    asset_id: "asset_1",
    status: "provisioning",
    version: 1,
  });
  assert.equal(result.state, "unavailable");
  assert.equal(calls.length, start + 1);
  assert.equal(calls[start].scope, "academy.media.inspect");
  assert.equal(calls[start].error, cause);
  assert.equal(calls[start].context.jobId, uploadId);
});

test("production diagnostics correlate an upload and redact unexpected parser failures", async (t) => {
  const { db } = await d1Fixture(t);
  const output = await build({
    stdin: {
      contents: `
      export { inspectAcademyReservation } from "./lib/server/academy-media";
      export { socialReply, socialJson } from "./lib/server/social-http";
      export { env } from "cloudflare:workers";
    `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    plugins: [
      {
        name: "local-worker-bindings",
        setup(builder) {
          builder.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "bindings",
            namespace: "fixture",
          }));
          builder.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
            contents: "export const env = {};",
          }));
        },
      },
    ],
  });
  const { env, inspectAcademyReservation, socialReply, socialJson } = await import(
    "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
  );
  Object.assign(env, {
    DB: db,
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    CLOUDFLARE_STREAM_API_TOKEN: "local-provider",
  });
  const records = [];
  t.mock.method(console, "error", (line) => records.push(JSON.parse(line)));
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const jobId = "academy_upload_" + crypto.randomUUID();
  const result = await inspectAcademyReservation({
    id: jobId,
    asset_id: "asset_1",
    status: "provisioning",
    version: 1,
  });
  assert.equal(result.state, "unavailable");
  assert.equal(records.length, 1);
  assert.equal(records[0].jobId, jobId);
  assert.equal(records[0].scope, "academy.media.inspect");
  assert.equal(records[0].level, "error");
  const requestId = crypto.randomUUID();
  const request = new Request("https://tngo.tv/api/social/me", {
    method: "POST",
    headers: { "x-request-id": requestId, "content-type": "application/json" },
    body: "private input",
  });
  const invalid = await socialReply(() => socialJson(request), 200, request);
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), { error: "INVALID_JSON" });
  assert.equal(records.length, 1);
  const failed = await socialReply(
    () => new Response("private provider payload").json(),
    200,
    request,
  );
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "SOCIAL_UNAVAILABLE" });
  assert.equal(records.length, 2);
  assert.equal(records[1].requestId, requestId);
  assert.equal(records[1].status, 503);
  assert.deepEqual(records[1].error, { type: "SyntaxError", stack: [] });
  assert.doesNotMatch(
    JSON.stringify(records),
    /private input|private provider payload|local-provider/,
  );
});
