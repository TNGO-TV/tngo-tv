import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const { addToBag } = await load("app/shop/add-to-bag.ts");

function answers(t, ...replies) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    calls.push({ url, ...init });
    const [status, body] = replies[calls.length - 1];
    return Response.json(body ?? {}, { status });
  });
  return calls;
}

test("one more is added to what the bag already holds", async (t) => {
  const calls = answers(
    t,
    [200, { scope: "scope-1", items: [{ product_id: "cap", quantity: 2 }] }],
    [200, {}],
  );
  assert.equal(await addToBag("cap"), "added");
  assert.equal(calls[1].url, "/api/shop/cart");
  assert.equal(calls[1].method, "PUT");
  assert.equal(calls[1].headers["x-tngo-account-scope"], "scope-1");
  assert.deepEqual(JSON.parse(calls[1].body), { productId: "cap", quantity: 3 });
});

test("a visitor is asked to sign in, and a sold-out product says so", async (t) => {
  answers(t, [401]);
  assert.equal(await addToBag("cap"), "sign_in");
  t.mock.reset();
  answers(t, [200, { scope: "s", items: [] }], [409]);
  await assert.rejects(addToBag("cap"), /no more/);
});
