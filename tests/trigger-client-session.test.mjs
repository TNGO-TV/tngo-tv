import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

test("public session store publishes opaque account changes and rejects unverified status", async () => {
  const events = new Map();
  let reply;
  let notifications = 0;
  const requests = [];
  const context = {
    exports: {},
    Date,
    Set,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return Response.json(reply);
    },
    window: {
      addEventListener: (name, fn) => events.set(name, fn),
      removeEventListener: (name) => events.delete(name),
    },
  };
  vm.runInNewContext(
    ts.transpileModule(await readFile("lib/client/customer-session.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    context,
  );
  const api = context.exports;
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  assert.equal(api.hasCustomerSession(), false);
  reply = { signedIn: true, userId: "trigger:first", expiresAt: Date.now() + 60000 };
  const close = api.subscribeCustomerSession(() => notifications++);
  await flush();
  assert.equal(api.customerSessionAccountId(), "trigger:first");
  reply = { signedIn: true, userId: "trigger:second", expiresAt: Date.now() + 60000 };
  events.get("focus")();
  await flush();
  assert.equal(api.customerSessionAccountId(), "trigger:second");
  for (const invalid of [
    { signedIn: true },
    { signedIn: true, userId: "contact@fixture.invalid", expiresAt: Date.now() + 60000 },
    { signedIn: true, userId: "trigger:second", expiresAt: Date.now() - 1 },
    { signedIn: false, userId: "trigger:second", expiresAt: Date.now() + 60000 },
  ]) {
    reply = invalid;
    events.get("focus")();
    await flush();
    assert.equal(api.hasCustomerSession(), false);
    assert.equal(api.customerSessionAccountId(), null);
  }
  assert.equal(notifications, 6);
  assert.ok(
    requests.every(
      (r) =>
        r.url === "/api/auth/session" &&
        r.options.credentials === "same-origin" &&
        r.options.cache === "no-store",
    ),
  );
  close();
  assert.equal(events.size, 0);
});
