import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("in a conversation only the other person's messages can be reported", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {MessageView} from "./app/social/messages";
        createRoot(document.querySelector("main")).render(
          <MessageView me={{id:"me", name:"Me"}} peerId="peer" initialFlare={null}/>);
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
          profile: { id: "peer", name: "Peer", type: "creator" },
          items: [message("m1", 1, "peer", "From them"), message("m2", 2, "me", "From me")],
        },
      });
    return r.fulfill({ json: { items: [], contacts: [], conversations: [] } });
  });
  await page.goto("https://tngo.tv/social/messages/peer");
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.getByText("From me", { exact: true }).waitFor();

  const theirs = page.locator("article.received"),
    mine = page.locator("article.sent");
  assert.equal(await theirs.getByRole("button", { name: "Report" }).count(), 1);
  // You can't report yourself, so your own messages carry no Report control.
  assert.equal(await mine.getByRole("button", { name: "Report" }).count(), 0);
  await theirs.getByRole("button", { name: "Report" }).click();
  await page.getByRole("dialog", { name: "Report this message" }).waitFor();
  assert.deepEqual(pageErrors, []);
});
