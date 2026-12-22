import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { build } from "esbuild";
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
  const bundle = await build({
    stdin: {
      contents:
        'export * from "./lib/client/account-e2ee-cleanup"; export * from "./lib/client/chat-store";',
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: "iife",
    globalName: "cleanup",
    target: "es2022",
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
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
    for (const id of ["trigger:first", "trigger:second"]) {
      const chat = await window.cleanup.openBrowserChat(id);
      await chat.commit(new Map([["index", new TextEncoder().encode(id)]]));
      // The first account's is still open, as in another tab.
      if (id === "trigger:second") chat.close();
    }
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
    const kept = [
      await window.cleanup.hasBrowserChat("trigger:first"),
      await window.cleanup.hasBrowserChat("trigger:second"),
    ];
    const chat = await window.cleanup.openBrowserChat("trigger:second");
    const other = new TextDecoder().decode(await chat.read("index"));
    chat.close();
    return { kept, other, rejected, waited, first, second };
  });
  assert.deepEqual(result.kept, [false, true]);
  assert.equal(result.other, "trigger:second");
  assert.equal(result.rejected, true);
  assert.equal(result.waited, true);
  assert.equal(result.first, null);
  assert.deepEqual(result.second, { fixtureKeys: "trigger:second", history: ["private fixture"] });
});
