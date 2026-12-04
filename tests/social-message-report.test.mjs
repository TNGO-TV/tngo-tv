import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("a thread keeps the frame's Report pill under your own messages, switched off", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {MessagesFrame} from "./app/social/social-frames";
        createRoot(document.querySelector("main")).render(
          <MessagesFrame me={{id:"me", displayName:"Me"}} peerId="peer"/>);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    loader: { ".css": "empty" },
    write: false,
    jsx: "automatic",
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1200 } });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route("https://tngo.tv/social/messages/peer", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  const message = (id, sequence, senderId, body) => ({
    id,
    sequence,
    senderId,
    body,
    createdAt: "2026-11-30T08:00:00Z",
    flare: null,
    sharedFlare: false,
  });
  await page.route("https://tngo.tv/api/social/**", (r) => {
    const path = new URL(r.request().url()).pathname;
    if (r.request().method() !== "GET") return r.fulfill({ json: {} });
    if (path === "/api/social/messages/peer")
      return r.fulfill({
        json: {
          profile: { id: "peer", displayName: "Peer", kind: "creator" },
          items: [message("m1", 1, "peer", "From them"), message("m2", 2, "me", "From me")],
        },
      });
    return r.fulfill({ json: { items: [], contacts: [], conversations: [] } });
  });
  await page.goto("https://tngo.tv/social/messages/peer");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByText("From me", { exact: true }).waitFor();

  const reports = page.getByRole("button", { name: "Report message" });
  assert.equal(await reports.count(), 2);
  // Theirs can be reported; yours shows the same pill with its word, switched off.
  assert.equal(await reports.nth(0).isEnabled(), true);
  assert.equal(await reports.nth(1).isDisabled(), true);
  assert.equal((await reports.nth(1).innerText()).trim(), "Report");
  assert.deepEqual(pageErrors, []);
});
