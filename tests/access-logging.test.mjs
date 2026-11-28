import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { calls } from "./support/log-stub.mjs";

test("account access logs a provider failure once with its request and safe response status", async () => {
  const request = new Request("https://tngo.tv/api/account/access");
  const failure = new Error("unavailable");
  let signedIn = true;
  const { GET } = await load("app/api/account/access/route.ts", {
    getCustomerContext: () => ({ user: signedIn ? { accountUserId: "fixture" } : null }),
    requireStudioOwner: async () => {
      throw failure;
    },
    brandStudioAccessForEmail: async () => null,
    academyStudioAccessForIdentity: async () => null,
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
  });
  const start = calls.length;
  signedIn = false;
  assert.equal((await GET(request)).status, 401);
  assert.equal(calls.length, start);
  signedIn = true;
  assert.equal((await GET(request)).status, 503);
  assert.deepEqual(calls.slice(start), [
    {
      method: "logError",
      scope: "public.account.permissions",
      error: failure,
      context: { request, status: 503 },
    },
  ]);
  failure.name = "AbortError";
  assert.equal((await GET(request)).status, 503);
  assert.equal(calls.length, start + 1);
});

test("a failed cache revision still renders the page and preserves the original exception", async () => {
  const { cachedWatch } = await load("worker/watch-cache.ts");
  const request = new Request("https://tngo.tv/watch?tab=films", {
    headers: { accept: "text/html" },
  });
  const failure = new Error("unavailable");
  const rendered = new Response("page");
  const start = calls.length;
  const response = await cachedWatch(
    request,
    {
      prepare() {
        throw failure;
      },
    },
    {},
    async () => rendered,
  );
  assert.equal(response, rendered);
  assert.deepEqual(calls.slice(start), [
    { method: "logError", scope: "public.watch.revision", error: failure, context: { request } },
  ]);
});

test("a caught invitation rate limit stays quiet while a storage failure records the 500", async () => {
  const { BrandStudioInputError, brandStudioError } = await load("lib/server/brand-studio.ts", {
    apiError: (code, message, status) => Response.json({ code, message }, { status }),
  });
  let failure = new BrandStudioInputError("INVITATION_RATE_LIMIT", "Try again later.", 429);
  const { POST } = await load("app/api/invitations/route.ts", {
    requireSameOrigin: () => null,
    getD1: () => ({}),
    sha256Hex: async () => "digest",
    invitationRateLimit: async () => {
      throw failure;
    },
    brandStudioError,
  });
  const request = new Request("https://tngo.tv/api/invitations", { method: "POST" });
  const start = calls.length;
  assert.equal((await POST(request)).status, 429);
  assert.equal(calls.length, start);
  failure = new Error("unavailable");
  assert.equal((await POST(request)).status, 500);
  assert.deepEqual(calls.slice(start), [
    {
      method: "logError",
      scope: "public.invitation.lookup",
      error: failure,
      context: { request, status: 500 },
    },
  ]);
});
