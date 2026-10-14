import test from "node:test";
import assert from "node:assert/strict";
import { fixtureAPI, fixtureAccounts } from "../src/fixtures.ts";
import { createTransport } from "../src/transport.ts";
import { parsePercent } from "../src/contracts.ts";
const path = "/api/mobile/v1/library";
test("account scope, sign-out and new-session reset", async () => {
  const a = fixtureAPI(fixtureAccounts[0], () => true),
    b = fixtureAPI(fixtureAccounts[1], () => true);
  await a.progress("demo-course", 100);
  assert.equal((await a.library())[0].percent, 100);
  assert.deepEqual(await b.library(), []);
  await assert.rejects(b.lesson("demo-course", "demo-lesson"), {
    code: "FORBIDDEN",
  });
  await assert.rejects(b.progress("demo-course", 100), { code: "FORBIDDEN" });
  await assert.rejects(fixtureAPI(null, () => true).library(), {
    code: "AUTH_REQUIRED",
  });
  assert.equal(
    (await fixtureAPI(fixtureAccounts[0], () => true).library())[0].percent,
    0,
  );
});
test("offline save is not queued; reconnect retains last confirmed progress", async () => {
  let online = true;
  const a = fixtureAPI(fixtureAccounts[0], () => online);
  await a.progress("demo-course", 25);
  online = false;
  await assert.rejects(a.progress("demo-course", 100), { code: "OFFLINE" });
  online = true;
  assert.equal((await a.library())[0].percent, 25);
  for (const invalid of [NaN, Infinity, -1, 101, "25"])
    assert.throws(() => parsePercent(invalid));
});
test("bearer request omits cookies, rejects redirects and does not retry writes", async () => {
  let count = 0;
  const api = createTransport(
    "https://api.example.test",
    async () => "test-token",
    async (url, options) => {
      count++;
      assert.equal(url.pathname, path);
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.headers.Authorization, "Bearer test-token");
      return Response.json({ error: "secret details" }, { status: 403 });
    },
  );
  await assert.rejects(
    api.request(path, (v) => v, {
      body: { percent: 100 },
      idempotencyKey: "event-1",
    }),
    { code: "FORBIDDEN" },
  );
  assert.equal(count, 1);
});
test("no token, invalid origin/path and malformed success fail closed", async () => {
  assert.throws(() => createTransport("http://bad.test", async () => ""));
  const api = createTransport(
    "https://api.example.test",
    async () => null,
    async () => {
      throw Error("must not send");
    },
  );
  await assert.rejects(
    api.request(path, (v) => v),
    { code: "AUTH_REQUIRED" },
  );
  for (const bad of [
    "https://other.test",
    "/api/account/access",
    "/api/mobile/v1/../secret",
    "/api/mobile/v1/library?token=x",
  ])
    await assert.rejects(
      api.request(bad, (v) => v),
      { code: "FORBIDDEN" },
    );
  const malformed = createTransport(
    "https://api.example.test",
    async () => "token",
    async () => new Response("<html>"),
  );
  await assert.rejects(
    malformed.request(path, (v) => v),
    { code: "INVALID_RESPONSE" },
  );
});
test("account switch discards a late response even when transport ignores abort", async () => {
  let release;
  const api = createTransport(
    "https://api.example.test",
    async () => "token",
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const pending = api.request(path, (v) => v);
  await new Promise((resolve) => setImmediate(resolve));
  api.clear();
  release(Response.json({ private: "account A" }));
  await assert.rejects(pending, { code: "CANCELLED" });
});
test("clear during token retrieval prevents request and error body is never exposed", async () => {
  let tokenReady;
  let sent = false;
  const api = createTransport(
    "https://api.example.test",
    () =>
      new Promise((resolve) => {
        tokenReady = resolve;
      }),
    async () => {
      sent = true;
      return Response.json({});
    },
  );
  const pending = api.request(path, (v) => v);
  api.clear();
  tokenReady("old-account-token");
  await assert.rejects(pending, { code: "CANCELLED" });
  assert.equal(sent, false);
});

test("public catalogue reads do not require a token and film ids may include underscores", async () => {
  const api = createTransport("https://tngotv.com", async () => null, async (url, options) => {
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(url.pathname, "/api/mobile/v1/films/official_media_film");
    return Response.json({ ok: true });
  });
  assert.deepEqual(await api.request("/api/mobile/v1/films/official_media_film", (value) => value, { auth: "optional" }), { ok: true });
  await assert.rejects(api.request("/api/mobile/v1/library", (value) => value), { code: "AUTH_REQUIRED" });
});

test("invalid JSON is a safe contract error and test cue boundaries are exact",async()=>{
 const {captionAt}=await import('../src/captions.ts');
 assert.equal(captionAt(0),'TNGO playback systems test.');
 assert.match(captionAt(3),/^Owned/);assert.equal(captionAt(10),'');
 const api=createTransport('https://api.example.test',async()=>'token',async()=>new Response('{broken',{headers:{'content-type':'application/json'}}));
 await assert.rejects(api.request(path,v=>v),{code:'INVALID_RESPONSE'});
});
