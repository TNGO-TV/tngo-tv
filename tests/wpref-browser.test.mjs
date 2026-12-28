import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { triggerWorker } from "./helpers/trigger-worker.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";

test(
  "W19/W20: two signed-in 390px tabs race Account and Social without relaxing privacy",
  { timeout: 180000 },
  async (t) => {
    const member = "preference_member";
    const worker = await triggerWorker(t, [member], {
      seedDatabase: async (db) => {
        const account = "trigger:" + member;
        db.prepare(
          "INSERT INTO memberships(account_user_id,status,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id,stripe_event_created,version) VALUES (?,'active','2099-01-01',0,?,?,0,1)",
        ).run(account, "customer-" + account, "sub-" + account);
        db.prepare(
          "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES (?,'Checker member',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
        ).run(account);
        db.prepare(
          "INSERT INTO community_verifications(account_user_id,status,version,requested_at,reviewed_at,reviewer_account_id,method,evidence_reference,expires_at) VALUES (?,'approved',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'fixture-reviewer','assisted_identity_review','fixture','2099-01-01')",
        ).run(account);
      },
    });
    const browser = await launchBrowser(chromium, worker.browserOptions);
    t.after(() => browser.close());
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width: 390, height: 900 },
    });
    t.after(() => context.close());
    await worker.configure(context, member);
    await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
    const api = (path, data) =>
      worker.api(
        context,
        path,
        data ? { method: "POST", headers: { origin: worker.origin }, data } : {},
      );
    const accountPath = "/api/account/preferences",
      socialPath = "/api/social/settings";
    const read = async () => (await api(accountPath)).json();
    const seed = await api("/api/social/me", { name: "Ada Fixture", bio: "" });
    assert.equal(seed.status(), 200, await seed.text());
    const account = await context.newPage(),
      social = await context.newPage();
    const errors = [];
    for (const tab of [account, social]) tab.on("pageerror", (e) => errors.push(e.message));
    const button = (tab, name) => tab.getByRole("button", { name, exact: true });
    const privacy = account.getByRole("checkbox", { name: "Private profile" });
    const email = account.getByRole("checkbox", { name: "Email notifications" });
    const visibility = social.locator(".sx-settings select").first();
    const follows = social.locator(".sx-settings").getByRole("checkbox", { name: "Follows" });
    async function open(tab) {
      const loaded = tab.waitForResponse(
        (r) =>
          r.request().method() === "GET" &&
          new URL(r.url()).pathname === (tab === account ? accountPath : socialPath),
      );
      await tab.goto(worker.origin + (tab === account ? "/account/settings" : "/social/settings"));
      const response = await loaded;
      assert.equal(response.status(), 200);
      await button(tab, "Save changes").waitFor();
      await tab.waitForFunction(() =>
        Array.from(document.querySelectorAll("button")).some(
          (el) => el.textContent.trim() === "Save changes" && !el.disabled,
        ),
      );
      return (await response.json()).revision;
    }
    const send = async (tab, name = "Save changes") => {
      const request = tab.waitForResponse(
        (r) =>
          r.request().method() === (tab === account ? "PATCH" : "POST") &&
          new URL(r.url()).pathname === (tab === account ? accountPath : socialPath),
      );
      await button(tab, name).click();
      return request;
    };
    const [a, b] = await Promise.all([open(account), open(social)]);
    assert.ok(a && a === b);
    await privacy.check();
    await follows.uncheck();
    const [left, right] = await Promise.all([send(account), send(social)]);
    assert.deepEqual([left.status(), right.status()].sort(), [200, 409]);
    for (const response of [left, right])
      assert.equal(response.request().postDataJSON().expectedRevision, a);
    assert.deepEqual(right.request().postDataJSON().notifications, { follow: false });
    assert.equal("privacy" in right.request().postDataJSON(), false);
    const stale = left.status() === 409 ? account : social;
    await button(stale, "Reload settings").waitFor();
    assert.equal(await privacy.isChecked(), true);
    assert.equal(await follows.isChecked(), false);
    if (left.status() === 409) {
      await open(account);
      await privacy.check();
      assert.equal((await send(account)).status(), 200);
    }
    assert.equal((await read()).privacy, "private");
    await open(account);
    const off = button(account.getByRole("group", { name: "Messages", exact: true }), "Off");
    await off.click();
    assert.equal((await send(account)).status(), 200);
    const legacy = {
      privacy: "private",
      comments: "everyone",
      notifications: {
        follow: true,
        comment: true,
        reply: true,
        flip: true,
        hit: true,
        miss: true,
      },
    };
    legacy.notifications.follow = (await read()).notifications.follow;
    assert.equal((await api(socialPath, legacy)).status(), 200);
    assert.equal((await read()).notifications.message, false);
    assert.equal((await api(socialPath, { ...legacy, privacy: "followers" })).status(), 409);
    assert.equal((await api(socialPath, { ...legacy, privacy: "public" })).status(), 409);
    await Promise.all([open(account), open(social)]);
    assert.equal(await off.getAttribute("aria-pressed"), "true");
    await visibility.selectOption("followers");
    await button(social, "Save changes").click();
    await button(social, "Confirm followers").waitFor();
    assert.equal((await read()).privacy, "private");
    assert.equal((await send(social, "Confirm followers")).status(), 200);
    await social.getByText("Saved", { exact: true }).waitFor();
    await email.uncheck();
    assert.equal((await send(account)).status(), 409);
    await button(account, "Reload settings").waitFor();
    assert.equal(await email.isChecked(), false);
    assert.equal((await read()).privacy, "followers");
    await open(account);
    await button(account.getByRole("group", { name: "Messages", exact: true }), "On").click();
    assert.equal((await send(account)).status(), 200);
    assert.equal((await read()).notifications.message, true);
    assert.equal((await read()).privacy, "followers");
    await visibility.selectOption("public");
    await button(social, "Save changes").click();
    assert.equal((await send(social, "Confirm public profile")).status(), 409);
    await button(social, "Reload settings").waitFor();
    assert.equal((await read()).privacy, "followers");
    await open(social);
    await visibility.selectOption("public");
    await button(social, "Save changes").click();
    assert.equal((await read()).privacy, "followers");
    const explicit = await send(social, "Confirm public profile");
    assert.equal(explicit.status(), 200);
    assert.equal(explicit.request().postDataJSON().confirmBroadenVisibility, true);
    assert.equal((await read()).privacy, "public");
    await open(account);
    await privacy.check();
    assert.equal((await send(account)).status(), 200);
    await account.getByText("Changes saved.", { exact: true }).first().waitFor();
    await privacy.uncheck();
    await button(account, "Save changes").click();
    await button(account, "Confirm public profile").waitFor();
    assert.equal((await read()).privacy, "private");
    const approved = await send(account, "Confirm public profile");
    assert.equal(approved.status(), 200);
    assert.equal(approved.request().postDataJSON().confirmBroadenVisibility, true);
    assert.equal((await read()).privacy, "public");
    assert.deepEqual(errors, []);
  },
);
