import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

test("Stripe request failures log the provider reference without payment or customer data", async (t) => {
  const output = await build({
    entryPoints: ["lib/server/stripe-academy.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    plugins: [
      {
        name: "bindings",
        setup(b) {
          b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({
            path: "env",
            namespace: "bindings",
          }));
          b.onLoad({ filter: /.*/, namespace: "bindings" }, () => ({
            contents: 'export const env={STRIPE_TEST_SECRET_KEY:"sk_test_fixture"}',
          }));
        },
      },
    ],
  });
  const { stripeRequest } = await import(
    "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].contents).toString("base64")
  );
  const lines = [];
  t.mock.method(console, "error", (line) => lines.push(JSON.parse(line)));
  let status = 502;
  let id = "req_Me9Pq2";
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        message: "private account data",
        card: "4242424242424242",
        email: "member@fixture.invalid",
      },
      { status, headers: { "request-id": id } },
    ),
  );
  await assert.rejects(() => stripeRequest("/v1/prices"));
  assert.equal(lines[0].scope, "payments.stripe.response");
  assert.equal(lines[0].status, 502);
  assert.match(lines[0].error.cause.message, /req_Me9Pq2/);
  id = "private account data";
  await assert.rejects(() => stripeRequest("/v1/prices"));
  status = 400;
  await assert.rejects(() => stripeRequest("/v1/prices"));
  fetch.mock.mockImplementation(async () => {
    throw new DOMException("Interrupted", "AbortError");
  });
  await assert.rejects(() => stripeRequest("/v1/prices"));
  assert.equal(lines.length, 2);
  const networkFailure = new TypeError("Connection lost", { cause: new Error("Connection reset") });
  networkFailure.stack = "TypeError: Connection lost\n    at providerTransport (transport.js:3:7)";
  fetch.mock.mockImplementation(async () => {
    throw networkFailure;
  });
  await assert.rejects(() => stripeRequest("/v1/prices"));
  assert.equal(lines[2].scope, "payments.stripe.fetch");
  assert.equal(lines[2].error.type, "TypeError");
  assert.equal(lines[2].error.cause.message, "Connection reset");
  assert.match(lines[2].error.stack[0], /providerTransport/);
  fetch.mock.mockImplementation(
    async () =>
      new Response("private account data", { headers: { "request-id": "req_ParseFail" } }),
  );
  await assert.rejects(() => stripeRequest("/v1/prices"));
  assert.equal(lines[3].error.type, "SyntaxError");
  assert.equal(lines[3].error.message, "Invalid Stripe response JSON");
  assert.equal(lines[3].error.cause.message, "req_ParseFail");
  assert.doesNotMatch(
    JSON.stringify(lines),
    /private account data|4242424242424242|member@fixture|sk_test_fixture/,
  );
});
