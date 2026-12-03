import assert from "node:assert/strict";
import test from "node:test";
import { filmCart } from "../app/watch/films/[itemId]/published-shopping.ts";

test("an offered checkout stays bound to its confirmed add across retries and subsequent adds", async () => {
  let failAdd = true;
  const calls = [];
  const add = filmCart(async (body, key) => {
    calls.push({ body, key });
    if (body.operation === "checkout.submit")
      return { id: "checkout", checkout_url: "https://store.test/checkout" };
    if (failAdd) {
      failAdd = false;
      throw Error("Unavailable");
    }
    const line = { product_id: body.product_id, quantity: 1 };
    return {
      confirmed_line: line,
      lines: [line],
      cart_revision: 1,
      next_action: { type: "start_store_checkout", cart_revision: 1 },
    };
  });
  await assert.rejects(add("perfume"));
  const first = await add("perfume"),
    later = await add("perfume");
  await first.startCheckout();
  await first.startCheckout();
  await later.startCheckout();
  assert.equal(calls[0].key, calls[1].key);
  assert.notEqual(calls[1].key, calls[2].key);
  assert.deepEqual(
    calls.slice(3).map((c) => c.key),
    [calls[1].key, calls[1].key, calls[2].key],
  );
  assert.deepEqual(calls[3].body, {
    operation: "checkout.submit",
    action: { type: "start_store_checkout", cart_revision: 1 },
  });
});

test("a confirmed line alone, an unrelated action or a stale revision cannot offer checkout", async () => {
  const line = { product_id: "perfume", quantity: 1 };
  for (const next_action of [
    undefined,
    { type: "other", cart_revision: 2 },
    { type: "start_store_checkout", cart_revision: 1 },
  ]) {
    const add = filmCart(async () => ({
      confirmed_line: line,
      lines: [line],
      cart_revision: 2,
      next_action,
    }));
    assert.equal((await add("perfume")).startCheckout, undefined);
  }
});
