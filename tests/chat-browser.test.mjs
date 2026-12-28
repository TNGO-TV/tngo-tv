/** Social chat in the built website, in a real browser and the real Workers
 * runtime with its real message log. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { chatWorker, person } from "./helpers/chat-worker.mjs";
import { chatClient, exchange, memoryStore, wasm } from "./support/chat-fixture.mjs";

const shots = "artifacts/chat";
mkdirSync(shots, { recursive: true });
const button = (page, name) => page.getByRole("button", { name, exact: true });
const log = (page) => page.getByRole("log");

async function setup(t, bindings) {
  const worker = await chatWorker(bindings);
  t.after(() => worker.close());
  const browser = await launchBrowser(chromium, worker.browserOptions);
  t.after(() => browser.close());
  const errors = [];
  const open = async (who, path = "/social/messages", options) => {
    const context = await person(worker, browser, who, options);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (line) => {
      if (/Content Security Policy/i.test(line.text())) errors.push(line.text());
    });
    page.on("dialog", (dialog) => dialog.accept());
    assert.equal((await page.goto(worker.origin + path)).status(), 200);
    return page;
  };
  const ready = async (page) => {
    await page.waitForFunction(() =>
      [...document.querySelectorAll("button")].some(
        (item) => item.textContent === "New chat" && !item.disabled,
      ),
    );
    return page;
  };
  return { worker, browser, open, ready, errors };
}
async function say(page, text) {
  await page.getByLabel("Message", { exact: true }).fill(text);
  await button(page, "Send").click();
}
async function fits(page, where) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "sideways scrolling: " + where,
  );
}
async function accessible(page, selector, where) {
  const result = await new AxeBuilder({ page })
    .include(selector)
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  assert.deepEqual(
    result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.target) })),
    [],
    where,
  );
}

test("two people chat, compare codes and nothing readable reaches the server", async (t) => {
  const { worker, open, ready, errors } = await setup(t);
  const ana = await ready(await open(0));
  // Ben hasn't opened Messages yet. What Ana writes waits on her side.
  await button(ana, "New chat").click();
  await ana
    .getByRole("dialog")
    .getByRole("button", { name: /Alpine Arms/ })
    .click();
  const secret = "Meet at gate four at nine";
  await say(ana, secret);
  await log(ana).getByText("Sends when Alpine Arms opens Messages").waitFor();
  const ben = await ready(await open(1));
  await ben.getByRole("button", { name: /Range Day/ }).click();
  await log(ben).getByText(secret, { exact: true }).waitFor({ timeout: 20000 });
  await log(ana).getByText("Delivered", { exact: true }).waitFor();
  await say(ben, "See you there https://tngo.tv/social/flares/fixture_flare_1 <b>x</b>");
  await log(ana).getByRole("link", { name: "Open Flare" }).waitFor();
  await log(ana).getByText("<b>x</b>").waitFor();

  // Both see the same code, and both confirm it.
  const codes = [];
  for (const [page, other] of [
    [ana, "Alpine Arms"],
    [ben, "Range Day"],
  ]) {
    await button(page, "Details").click();
    const dialog = page.getByRole("dialog", { name: other });
    await dialog.getByRole("button", { name: "Compare safety code" }).click();
    codes.push(await dialog.locator("code").textContent());
    if (page === ana) {
      await accessible(ana, ".sx-messageDialog", "safety code");
      await ana.screenshot({ path: shots + "/safety-code.png" });
    }
    await dialog.getByRole("button", { name: "They match" }).click();
    await dialog.getByText("Verified", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  }
  assert.match(codes[0], /^(\d{5} ){11}\d{5}$/);
  assert.equal(codes[0], codes[1]);

  // A second browser of Ben's joins by itself; Ana is asked before writing on.
  const laptop = await ready(await open(1));
  await ana.getByRole("alert").getByText("is using a new device").waitFor({ timeout: 20000 });
  assert.ok(await ana.getByLabel("Message", { exact: true }).isDisabled());
  await ana.screenshot({ path: shots + "/new-device.png" });
  await button(ana, "Check").click();
  await button(ana, "Continue without comparing").click();
  await ana.keyboard.press("Escape");
  await say(ana, "Now on both");
  await laptop.getByRole("button", { name: /Range Day/ }).click();
  for (const page of [ben, laptop])
    await log(page).getByText("Now on both", { exact: true }).waitFor({ timeout: 20000 });
  // Ben switches the second one off. It stops at once.
  await button(ben, "Security and devices").click();
  assert.equal(await ben.getByText("This browser", { exact: true }).count(), 1);
  await ben
    .locator(".sx-messageMember")
    .filter({ hasNotText: "This browser" })
    .getByRole("button")
    .click();
  await laptop.getByText("Messages is switched off in this browser").waitFor({ timeout: 20000 });
  await ben.keyboard.press("Escape");

  // Everything is still there after a reload, and the widths all fit.
  await ana.reload();
  await ready(ana);
  await ana.getByRole("button", { name: /Alpine Arms/ }).click();
  await log(ana).getByText(secret, { exact: true }).waitFor();
  for (const width of [390, 1440, 1920]) {
    await ana.setViewportSize({ width, height: 1000 });
    await fits(ana, "chat at " + width);
    await ana.screenshot({ path: `${shots}/chat-${width}.png` });
    await accessible(ana, ".sx-messageWorkspace", "chat at " + width);
  }
  // Initials are hidden from the accessibility check, so their contrast is read here.
  const faint = await ana.evaluate(() => {
    const light = (color) => {
      const [r, g, b] = color.match(/\d+/g).map((part) => {
        const value = part / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll(".sx-avatar, .sc-avatar, .sc-sideIdentity span")]
      .filter((mark) => mark.textContent.trim() && mark.checkVisibility())
      .map((mark) => {
        const { color, backgroundColor } = getComputedStyle(mark);
        const [low, high] = [light(color), light(backgroundColor)].sort((x, y) => x - y);
        return { letters: mark.textContent, contrast: (high + 0.05) / (low + 0.05) };
      })
      .filter(({ contrast }) => contrast < 4.5);
  });
  assert.deepEqual(faint, []);
  await ana.setViewportSize({ width: 390, height: 844 });
  await button(ana, "Back to conversations").click();
  await fits(ana, "list at 390");
  await ana.screenshot({ path: shots + "/list-390.png" });
  await accessible(ana, ".sx-messageWorkspace", "list at 390");

  const tables = await worker.localDatabase
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\'",
    )
    .all();
  for (const { name } of tables.results) {
    const { results } = await worker.localDatabase.prepare(`SELECT * FROM "${name}"`).all();
    assert.ok(!JSON.stringify(results).includes("gate four"), name);
  }
  // What this browser keeps is sealed as well.
  const stored = await ana.evaluate(async () => {
    const { name } = (await indexedDB.databases()).find((db) => db.name.startsWith("tngo-chat:"));
    const db = await new Promise((resolve) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
    });
    const all = (store) =>
      new Promise((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
      });
    const [key] = await all("key");
    const values = await all("values");
    db.close();
    return {
      extractable: key.extractable,
      count: values.length,
      text: values.map((value) => new TextDecoder("latin1").decode(value.data)).join(""),
    };
  });
  assert.equal(stored.extractable, false);
  assert.ok(stored.count >= 4);
  assert.ok(!stored.text.includes("gate four"));
  assert.deepEqual(errors, []);
});

test("groups, event rooms, sharing a Flare, and unread chats on Social", async (t) => {
  const { open, ready, errors } = await setup(t);
  const ben = await ready(await open(1));
  const ana = await ready(await open(0, "/social/messages?flare=fixture_flare_1"));
  await ana.getByText("Who should get this Flare?").waitFor();
  await button(ana, "New chat").click();
  await ana
    .getByRole("dialog")
    .getByRole("button", { name: /Alpine Arms/ })
    .click();
  assert.match(
    await ana.getByLabel("Message", { exact: true }).inputValue(),
    /\/social\/flares\/fixture_flare_1$/,
  );
  await button(ana, "Send").click();
  await log(ana).getByText("Delivered", { exact: true }).waitFor({ timeout: 20000 });
  // The row shows it is new until Ben opens it.
  await ben.getByLabel("1 unread").waitFor();

  await button(ana, "New group").click();
  await ana.getByLabel("Group name").fill("Range squad");
  await ana.getByLabel("Alpine Arms", { exact: true }).check();
  await ana.screenshot({ path: shots + "/new-group.png" });
  await button(ana, "Create group").click();
  await ana.getByRole("heading", { name: "Range squad", exact: true }).waitFor();
  await ana.getByLabel("Disappearing messages").selectOption("24h");
  await say(ana, "Squad only");
  await log(ana)
    .getByText(/^Disappears/)
    .waitFor();
  await ben.getByRole("button", { name: /Range squad/ }).click();
  await log(ben).getByText("Squad only", { exact: true }).waitFor({ timeout: 20000 });
  // You can't report yourself, so your own messages carry no Report control.
  assert.equal(await log(ana).getByRole("button", { name: "Report" }).count(), 0);
  await button(ben, "Report").click();
  await ben.getByLabel("Share this message with TNGO").check();
  await button(ben, "Send report").click();
  await ben.getByText("Reported. Thank you, we will look at it.").waitFor();
  await ben.keyboard.press("Escape");

  await button(ana, "Event rooms").click();
  await button(ana, "Open the room for Winter Match").click();
  await ana.getByText("Public room · any member can join").waitFor();
  assert.equal(await ana.getByText("End-to-end encrypted").count(), 0);
  await say(ana, "Hello room");
  await log(ana).getByText("Sent", { exact: true }).waitFor();
  await ana.screenshot({ path: shots + "/room.png" });
  await button(ben, "Event rooms").click();
  await button(ben, "Join Winter Match").click();
  await ben.getByText("You see messages from the moment you join.").waitFor();
  await say(ana, "Second");
  await log(ben).getByText("Second", { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(await log(ben).getByText("Hello room").count(), 0);

  // Another Social page shows the chats too, and links into them.
  await ben.goto(new URL("/social", ben.url()).href);
  await ben.getByRole("link", { name: /Range squad/ }).click();
  await log(ben).getByText("Squad only", { exact: true }).waitFor({ timeout: 20000 });
  // A person's page leads to the chat with them.
  await ana.goto(new URL("/social/messages/fixture_peer", ana.url()).href);
  await ana.getByRole("heading", { name: "Alpine Arms", exact: true }).waitFor();
  // Leaving ends it for both.
  await button(ana, "Details").click();
  await button(ana, "Delete chat").click();
  await ana.getByRole("dialog").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
});

test("two tabs, no connection, no storage, and chat switched off", async (t) => {
  const { worker, open, ready, errors } = await setup(t);
  const ben = await ready(await open(1));
  const ana = await ready(await open(0, "/social/messages/fixture_peer"));
  await say(ana, "from tab one");
  const second = await ana.context().newPage();
  second.setDefaultTimeout(15000);
  await second.goto(worker.origin + "/social/messages");
  await ready(second);
  await second.getByRole("button", { name: /Alpine Arms/ }).click();
  await Promise.all([say(ana, "tab one again"), say(second, "from tab two")]);
  await ben.getByRole("button", { name: /Range Day/ }).click();
  for (const text of ["from tab one", "tab one again", "from tab two"])
    await log(ben).getByText(text, { exact: true }).waitFor({ timeout: 20000 });
  await second.close();

  await ana.context().setOffline(true);
  await say(ana, "written underground");
  await ana.getByText(/You're offline/).waitFor({ timeout: 20000 });
  await log(ana).getByText("Sending", { exact: true }).waitFor();
  await ana.context().setOffline(false);
  await log(ben).getByText("written underground", { exact: true }).waitFor({ timeout: 30000 });
  assert.equal(await log(ben).getByText("written underground", { exact: true }).count(), 1);

  // Without storage nothing is sent, and it works once storage does.
  const blocked = await open(0, "/social/security");
  await blocked.context().addInitScript(() => {
    globalThis.realOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = () => {
      throw new Error("blocked");
    };
  });
  await blocked.goto(worker.origin + "/social/messages");
  await blocked.getByText(/doesn't let TNGO save messages/).waitFor();
  assert.equal(await blocked.locator("textarea").count(), 0);
  await blocked.evaluate(() => (IDBFactory.prototype.open = globalThis.realOpen));
  await button(blocked, "Try again").click();
  await ready(blocked);

  // A core that isn't the one this page was built with never runs.
  const tampered = await open(0, "/social/security");
  await tampered.route("**/chat/core-*.wasm", async (route) => {
    const body = Buffer.from(wasm);
    body[body.length - 1] ^= 1;
    await route.fulfill({ contentType: "application/wasm", body });
  });
  await tampered.goto(worker.origin + "/social/messages");
  await tampered.getByText(/couldn't start safely/).waitFor();

  const off = await open(0, "/social/security");
  let posts = 0;
  await off.route("**/api/social/chat", (route) => {
    if (route.request().method() === "POST") posts++;
    return route.fulfill({ json: { enabled: false } });
  });
  await off.goto(worker.origin + "/social/messages");
  await off.getByText("Messages isn't available").waitFor();
  assert.equal(posts, 0);
  assert.deepEqual(errors, []);
});

test("the phone app's own way in works, and nothing else gets through it", async (t) => {
  const { worker, open, ready } = await setup(t);
  const url = worker.origin + "/api/social/chat";
  const token = worker.issuer.token("user_fixturesocial");
  const post = (headers, body, address = url) =>
    worker.runtime.dispatchFetch(address, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  const capability = await worker.runtime.dispatchFetch(url, {
    headers: { authorization: "Bearer " + token },
  });
  assert.deepEqual(await capability.json(), {
    enabled: true,
    accountId: "trigger:user_fixturesocial",
    profileId: "fixture_me",
  });
  // The same client the app runs, against the built website.
  let last;
  const phone = chatClient.createChatClient({
    profile: "fixture_me",
    label: "Phone",
    core: exchange,
    store: memoryStore(),
    randomId: () => crypto.randomUUID(),
    async request(input) {
      last = input;
      const response = await post({ authorization: "Bearer " + token }, input);
      const answer = await response.json();
      if (!response.ok) throw Object.assign(new Error(answer.error), { code: answer.error });
      return answer;
    },
  });
  await phone.enroll();
  const ben = await ready(await open(1));
  const { id } = await phone.create("Ben", "dm", ["fixture_peer"], null);
  await phone.send(id, "from the phone");
  await ben.getByRole("button", { name: /Range Day/ }).click();
  await log(ben).getByText("from the phone", { exact: true }).waitFor({ timeout: 20000 });
  await say(ben, "from the website");
  await log(ben).getByText("Sent", { exact: true }).waitFor({ timeout: 20000 });
  await phone.sync();
  assert.equal((await phone.history(id)).items.at(-1).body, "from the website");

  const bearer = { authorization: "Bearer " + token };
  assert.equal((await post(bearer, last)).status, 200);
  assert.equal((await post({}, last)).status, 401);
  assert.equal((await post({ authorization: "Bearer invalid" }, last)).status, 401);
  for (const extra of [
    { cookie: "__session=" + token },
    { origin: "https://untrusted.invalid" },
    { "sec-fetch-site": "cross-site" },
    { referer: "https://untrusted.invalid/" },
  ])
    assert.equal((await post({ ...bearer, ...extra }, last)).status, 403);
  assert.equal((await post(bearer, last, url + "/other")).status, 403);
  assert.equal(
    (await post(bearer, {}, worker.origin + "/api/social/messages/fixture_peer")).status,
    403,
  );
  for (const claims of [
    { client_id: undefined },
    { azp: "https://untrusted.invalid" },
    { iss: "https://wrong.fixture.invalid" },
    { exp: Math.floor(Date.now() / 1000) - 120 },
  ]) {
    const other = worker.issuer.token("user_fixturesocial", claims);
    assert.equal((await post({ authorization: "Bearer " + other }, last)).status, 401);
  }
  // Someone else's account can't use this device's requests.
  const stranger = worker.issuer.token("user_fixturepeer");
  assert.equal((await post({ authorization: "Bearer " + stranger }, last)).status, 403);
  // A page elsewhere can't use a signed-in browser.
  const foreign = await worker.request(ben.context()).post(url, {
    headers: { origin: "https://untrusted.invalid" },
    data: last,
  });
  assert.equal(foreign.status(), 403);
});

test("CHTIME a denied device clears both tabs without clearing the other peer", async (t) => {
  const { worker, open, ready, errors } = await setup(t);
  const peer = await ready(await open(1));
  const first = await ready(await open(0, "/social/messages/fixture_peer"));
  const text = "synthetic pending view";
  await say(first, text);
  await log(first).getByText(text, { exact: true }).waitFor();
  const second = await first.context().newPage();
  second.setDefaultTimeout(15000);
  await second.setViewportSize({ width: 390, height: 844 });
  await second.goto(worker.origin + "/social/messages");
  await ready(second);
  await second.getByRole("button", { name: /Alpine Arms/ }).click();
  await log(second).getByText(text, { exact: true }).waitFor();
  await button(first, "New chat").click();
  await first.getByRole("dialog").waitFor();
  // Only the second tab receives the synthetic denial. The first uses BroadcastChannel.
  await second.route("**/api/social/chat", (route) =>
    route.fulfill({ status: 403, json: { error: "CHAT_DEVICE_REVOKED" } }),
  );
  await second.evaluate(() => window.dispatchEvent(new Event("online")));
  for (const tab of [first, second]) {
    await tab
      .getByText("Messages is switched off in this browser", { exact: true })
      .waitFor({ state: "attached" });
    assert.equal(await tab.getByText(text, { exact: true }).count(), 0);
    assert.equal(await tab.getByRole("dialog").count(), 0);
    assert.equal(await tab.getByRole("log").count(), 0);
  }
  await ready(peer);
  assert.deepEqual(errors, []);
});
