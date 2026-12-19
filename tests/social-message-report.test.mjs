import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

test("closed conversations never fetch or expose either person's history or report controls", async (t) => {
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
  const privateRequests = [];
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
    privateRequests.push({ path, method: r.request().method() });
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
  await page
    .getByRole("heading", { name: "Private messaging is unavailable", exact: true })
    .waitFor();
  // Keep both sentinel bodies in the mock above: neither may be fetched or displayed.
  assert.deepEqual(privateRequests, []);
  for (const body of ["From me", "From them"])
    assert.equal(await page.getByText(body, { exact: true }).count(), 0);
  assert.equal(await page.getByRole("textbox").count(), 0);
  assert.equal(await page.getByRole("button", { name: "Send", exact: true }).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Report", exact: true }).count(), 0);
  assert.equal(await page.getByRole("dialog", { name: "Report this message" }).count(), 0);
  assert.deepEqual(pageErrors, []);
});
