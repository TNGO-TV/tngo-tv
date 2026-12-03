// Run against a published, tracked fragrance film and a fresh member cart on the
// disposable three-service stack. Only the first checkout *response* is dropped.
import assert from "node:assert/strict";

export async function verifyMemberCheckout(page, filmUrl) {
  const { width, height } = page.viewportSize();
  const responses = [];
  const addKeys = [];
  let add, shoppingUrl;
  await page.route("**/shopping", async (route) => {
    const request = route.request();
    const { operation, action } = request.postDataJSON();
    const key = await request.headerValue("idempotency-key");
    if (operation === "cart.add") {
      addKeys.push(key);
      const result = await route.fetch();
      if (!add) {
        assert.equal(result.status(), 200);
        add = await result.json();
        shoppingUrl = request.url();
        assert.equal(add.confirmed_line.quantity, 1);
        assert.equal(add.next_action.type, "start_store_checkout");
        assert.equal(add.next_action.cart_revision, add.cart_revision);
      }
      return route.fulfill({ response: result });
    }
    if (operation !== "checkout.submit") return route.continue();
    assert.equal(request.url(), shoppingUrl);
    assert.ok(key && key === addKeys[0]);
    assert.deepEqual(action, add.next_action);
    const result = await route.fetch();
    assert.equal(result.status(), 200);
    const { id, checkout_url } = await result.json();
    assert.ok(id && URL.parse(checkout_url)?.protocol === "https:");
    responses.push({ id, checkout_url });
    return responses.length === 1 ? route.abort() : route.fulfill({ response: result });
  });
  await page.goto(filmUrl);
  const gate = page.getByRole("button", { name: /^I am 18 or older/ });
  if (await gate.isVisible()) await gate.click();
  const marker = page.getByRole("button", { name: "Fragrance", exact: true });
  await page.getByRole("button", { name: "Play", exact: true }).first().click();
  await page.waitForFunction(() => document.querySelector("video")?.currentTime > 0);
  await marker.click();
  const panel = page.getByRole("dialog", { name: "Fragrance" });
  const button = panel.getByRole("button", { name: "Add to cart", exact: true });
  await button.waitFor();
  assert.ok(await page.locator("video").evaluate((v) => v.paused));
  let scrollTop = 0;
  if (width === 390) {
    for (const size of [
      { width: 844, height: 390 },
      { width, height },
    ]) {
      await page.setViewportSize(size);
      await page.waitForFunction(() => {
        const box = document.querySelector("dialog[open]")?.getBoundingClientRect();
        return box && box.height > 0 && box.bottom <= innerHeight - 7;
      });
    }
    await panel.hover();
    await page.mouse.wheel(0, 650);
    await page.waitForFunction(() => document.querySelector("dialog").scrollTop > 0);
    scrollTop = await panel.evaluate((el) => el.scrollTop);
  }
  await button.click();
  await panel.getByText("Added to cart.", { exact: true }).waitFor();
  const start = panel.getByRole("button", { name: "Start checkout", exact: true });
  await start.dblclick();
  await panel.getByRole("button", { name: "Retry checkout", exact: true }).click();
  const link = panel.getByRole("link", { name: "Continue to checkout" });
  await link.waitFor();
  assert.equal(responses.length, 2);
  assert.deepEqual(responses[0], responses[1]);
  assert.equal(await link.getAttribute("href"), responses[0].checkout_url);
  const cart = await page.evaluate(async (url) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "cart.read" }),
    });
    return { status: response.status, data: await response.json() };
  }, shoppingUrl);
  assert.equal(cart.status, 200);
  assert.equal(cart.data.lines.length, 1);
  assert.equal(cart.data.lines[0].quantity, 1);
  assert.equal(cart.data.lines[0].product_id, add.confirmed_line.product_id);
  assert.equal(addKeys.length, 1);
  await panel.getByRole("button", { name: "Back to video" }).click();
  assert.ok(await marker.evaluate((el) => document.activeElement === el));
  await page.waitForFunction(() => !document.querySelector("video").paused);
  // After recording the one-unit checkout, verify that a new deliberate add
  // generates a fresh key without mutating the already-confirmed test cart.
  await marker.click();
  let laterKey;
  await page.route(
    "**/shopping",
    async (route) => {
      laterKey = await route.request().headerValue("idempotency-key");
      assert.equal(route.request().postDataJSON().operation, "cart.add");
      return route.abort();
    },
    { times: 1 },
  );
  await button.click();
  await panel.getByText("The store’s cart could not be updated.", { exact: true }).waitFor();
  assert.ok(laterKey && laterKey !== addKeys[0]);
  return {
    width,
    height,
    panelScrollTop: scrollTop,
    quantity: 1,
    revision: add.cart_revision,
    checkoutSubmissions: responses.length,
    sameUnpaidCheckout: true,
    cartRead: cart.status,
    restoredPlaying: true,
    freshLaterKey: true,
  };
}
