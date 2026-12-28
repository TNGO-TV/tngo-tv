import test from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { triggerWorker } from "./helpers/trigger-worker.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";

test(
  "native signed-in Account Security lists/revokes devices and typed deletion clears scoped local data and D1 access",
  { timeout: 180000 },
  async (t) => {
    const subjects = ["account_member", "other_member"];
    const removed = new Set();
    const deleted = [];
    const calls = [];
    const worker = await triggerWorker(t, subjects, {
      bindings: {
        TRIGGER_ACCOUNT_API_URL: "https://tank.fixture.invalid",
        TRIGGER_ACCOUNT_API_APP_KEY: "fixture-app-key",
      },
      outbound: async (request) => {
        assert.equal(new URL(request.url).origin, "https://tank.fixture.invalid");
        assert.equal(request.headers.get("X-Trigger-App-Key"), "fixture-app-key");
        assert.equal(request.headers.get("origin"), null);
        assert.equal(request.headers.get("accept"), "application/json");
        const token = request.headers.get("authorization")?.slice(7);
        const [header, payload] = token
          .split(".")
          .slice(0, 2)
          .map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));
        assert.equal(header.alg, "RS256");
        assert.ok(subjects.includes(payload.sub));
        const sub = payload.sub;
        const path = new URL(request.url).pathname;
        calls.push({ path, method: request.method, sub });
        const row = (id, current) => ({
          id,
          createdAt: "2026-12-20T10:00:00Z",
          lastActiveAt: "2026-12-20T12:00:00Z",
          expiresAt: null,
          device: current ? "This browser" : "Phone",
          current,
        });
        if (request.method === "GET")
          return Response.json({
            sessions: [row(sub + "_current", true), row(sub + "_phone", false)].filter(
              (x) => !removed.has(x.id),
            ),
          });
        if (path === "/v1/trigger/accounts/me") {
          assert.equal(request.headers.get("x-trigger-session-receipt"), "subject");
          assert.equal(request.headers.get("content-type"), "application/json");
          assert.equal(await request.text(), '{"confirm":"DELETE"}');
          deleted.push(sub);
          return Response.json({
            deleted: true,
            userId: "trigger:" + sub,
            steps: { vault: "purged", identity: "deleted", sessions: "revoked" },
          });
        }
        const id = path.split("/").at(-1);
        if (!id.startsWith(sub + "_"))
          return Response.json({ detail: { error: "TRIGGER_SESSION_NOT_FOUND" } }, { status: 404 });
        removed.add(id);
        return Response.json({ revoked: true, id });
      },
    });
    const browser = await launchBrowser(chromium, worker.browserOptions);
    t.after(() => browser.close());
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    t.after(() => context.close());
    await worker.configure(context, subjects[0]);
    await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await mkdir("artifacts/trigger-account", { recursive: true });
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(worker.origin + "/account/settings");
      await page.getByRole("heading", { name: "Active devices" }).waitFor();
      await page.getByRole("button", { name: "Sign out Phone", exact: true }).waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({
        path: `artifacts/trigger-account/security-${width}.png`,
        fullPage: true,
      });
    }
    await page.getByRole("button", { name: "Sign out Phone", exact: true }).click();
    await page.getByText("Device signed out.", { exact: true }).waitFor();
    assert.equal(removed.has("account_member_phone"), true);
    const scope = await page.evaluate(async () => {
      const b = new TextEncoder().encode("tngo-account:trigger:account_member");
      return [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))]
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
    });
    const foreign = await worker.api(context, "/api/account/sessions/other_member_phone", {
      method: "DELETE",
      headers: { origin: worker.origin, "x-tngo-account-scope": scope },
    });
    assert.equal(foreign.status(), 404);
    assert.equal(removed.has("other_member_phone"), false);
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const r = indexedDB.open("tngo-e2ee-v1", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("accounts");
        r.onsuccess = () => resolve(r.result);
        r.onerror = reject;
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("accounts", "readwrite");
        for (const id of ["trigger:account_member", "trigger:other_member"])
          tx.objectStore("accounts").put({ fixture: "private" }, id);
        tx.oncomplete = resolve;
        tx.onerror = reject;
      });
      db.close();
    });
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Delete account" });
    await dialog.getByLabel("Type DELETE").fill("delete");
    assert.equal(
      await dialog.getByRole("button", { name: "Delete account", exact: true }).isDisabled(),
      true,
    );
    await dialog.getByRole("button", { name: "Cancel" }).click();
    assert.equal(deleted.length, 0);
    await page.getByRole("button", { name: "Delete account", exact: true }).click();
    await dialog.getByLabel("Type DELETE").fill("DELETE");
    await dialog.getByRole("button", { name: "Delete account", exact: true }).click();
    await page.waitForURL(worker.origin + "/");
    assert.deepEqual(deleted, ["account_member"]);
    const local = await page.evaluate(async () => {
      const db = await new Promise((r) => {
        const q = indexedDB.open("tngo-e2ee-v1", 1);
        q.onsuccess = () => r(q.result);
      });
      const keys = await new Promise((r) => {
        const q = db.transaction("accounts").objectStore("accounts").getAllKeys();
        q.onsuccess = () => r(q.result);
      });
      db.close();
      return keys;
    });
    assert.deepEqual(local, ["trigger:other_member"]);
    const db = await worker.runtime.getD1Database("DB");
    assert.equal(
      (
        await db
          .prepare(
            "SELECT account_user_id FROM account_erasure_acknowledgements WHERE account_user_id=? AND sessions_status='revoked'",
          )
          .bind("trigger:account_member")
          .first()
      ).account_user_id,
      "trigger:account_member",
    );
    assert.equal((await worker.api(context, "/api/auth/session")).status(), 200);
    assert.equal((await (await worker.api(context, "/api/auth/session")).json()).signedIn, false);
    const other = await browser.newContext({ ignoreHTTPSErrors: true });
    t.after(() => other.close());
    await worker.configure(other, "other_member");
    const otherScope = await page.evaluate(async () =>
      [
        ...new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode("tngo-account:trigger:other_member"),
          ),
        ),
      ]
        .map((x) => x.toString(16).padStart(2, "0"))
        .join(""),
    );
    const revoked = await worker.api(other, "/api/account/sessions/other_member_current", {
      method: "DELETE",
      headers: { origin: worker.origin, "x-tngo-account-scope": otherScope },
    });
    assert.equal(revoked.status(), 200);
    assert.equal((await revoked.json()).current, true);
    assert.match(revoked.headers()["set-cookie"], /Max-Age=0/);
    assert.deepEqual(errors, []);
  },
);
