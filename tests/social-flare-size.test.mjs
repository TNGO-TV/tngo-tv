import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";

// Owner, 21 Dec 2026: Flares in the Social feed were drawn 640x800, so one never fitted on a
// laptop screen. The feed shows the whole 4:5 picture at a fixed 240x300, whatever the file size.
test("Social feed shows whole Flares at TNGO's compact size", async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
        import {createRoot} from "react-dom/client";
        import {FlareList} from "./app/social/social-ui";
        const caption = "A long caption about a rifle stock made for the mountain hunt. ".repeat(12);
        const brand = (id) => ({id, source:"brand", created_at:"2026-12-01T00:00:00Z", caption,
          channel:{slug:"fixture", name:"Fixture", type:"brand", href:"/brands/fixture"},
          image:{src:"/flare.svg", alt:"Fixture"}, href:"/brands/fixture"});
        const member = {id:"m", profile_id:"p", name:"Member", verified:0, type:"viewer", caption,
          status:"published", created_at:"2026-12-01T00:00:00Z", hit:0, miss:0, flip:0, version:1,
          images:[{id:"i", width:2160, height:2700, alt:"Fixture"}]};
        createRoot(document.querySelector("main")).render(
          <FlareList items={[brand("a"), member, brand("b")]}/>);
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
  const css =
    "*{box-sizing:border-box} body{margin:0} main{max-width:640px}" +
    (await readFile("app/social/social.css", "utf8"));
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());

  for (const [width, picture] of [
    [1440, [240, 300]],
    [640, [240, 300]],
    [390, [390, 487.5]],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 700 } });
    await page.route("https://tngo.tv/**", (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/social")
        return route.fulfill({
          contentType: "text/html",
          body: `<style>${css}</style><main class="sx" style="padding:0"></main>`,
        });
      if (route.request().resourceType() === "image")
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="2160" height="2700"/>',
        });
      return route.fulfill({
        json: { comments: [], items: [] },
      });
    });
    await page.goto("https://tngo.tv/social");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.locator(".sx-flare").nth(2).waitFor();
    const cards = await page.locator(".sx-flare").evaluateAll((nodes) =>
      nodes.map((node) => {
        const image = node.querySelector(".sx-flareMedia img").getBoundingClientRect();
        return {
          image: [image.width, image.height],
          height: node.getBoundingClientRect().height,
          overflow: node.scrollWidth - node.clientWidth,
        };
      }),
    );
    assert.equal(cards.length, 3);
    for (const card of cards) {
      assert.deepEqual(card.image, picture, `picture size at ${width}px`);
      assert.ok(card.overflow <= 0, `no sideways overflow at ${width}px`);
      if (width >= 640)
        assert.ok(card.height <= 302, `card is ${card.height}px tall at ${width}px`);
    }
    await page.close();
  }
});
