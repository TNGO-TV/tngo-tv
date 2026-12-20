import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import ts from "typescript";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("accepted account deletion wipes only its own browser keys/history under the shared account lock", async (t) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<!doctype html><title>Account cleanup</title>");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((r) => server.close(r)));
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const source = await readFile("lib/client/account-e2ee-cleanup.ts", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  await page.evaluate((code) => {
    window.cleanup = {};
    new Function("exports", code)(window.cleanup);
  }, code);
  const result = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("tngo-e2ee-v1", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("accounts");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("accounts", "readwrite");
      for (const id of ["trigger:first", "trigger:second"])
        tx.objectStore("accounts").put({ fixtureKeys: id, history: ["private fixture"] }, id);
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
    let rejected = false;
    try {
      await window.cleanup.clearAccountBrowserE2eeData("");
    } catch {
      rejected = true;
    }
    let release;
    let locked;
    const ready = new Promise((r) => (locked = r));
    const held = navigator.locks.request("tngo-e2ee:trigger:first", () => {
      locked();
      return new Promise((r) => (release = r));
    });
    await ready;
    let completed = false;
    const cleaning = window.cleanup
      .clearAccountBrowserE2eeData("trigger:first")
      .then(() => (completed = true));
    await new Promise((r) => setTimeout(r, 30));
    const waited = !completed;
    release();
    await held;
    await cleaning;
    const read = (id) =>
      new Promise((resolve, reject) => {
        const r = db.transaction("accounts").objectStore("accounts").get(id);
        r.onsuccess = () => resolve(r.result ?? null);
        r.onerror = () => reject(r.error);
      });
    const first = await read("trigger:first"),
      second = await read("trigger:second");
    await window.cleanup.clearAccountBrowserE2eeData("trigger:first");
    db.close();
    return { rejected, waited, first, second };
  });
  assert.equal(result.rejected, true);
  assert.equal(result.waited, true);
  assert.equal(result.first, null);
  assert.deepEqual(result.second, { fixtureKeys: "trigger:second", history: ["private fixture"] });
});
