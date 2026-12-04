import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { FigmaLayoutView, layout } from "./support/figma-layout-fixture.mjs";

test("policy header artwork preserves the accessible search link and both live account labels", async () => {
  const frames = await layout("legal--_policy");
  const html = renderToStaticMarkup(React.createElement(FigmaLayoutView, { layouts: frames }));
  const browser = await launchBrowser(chromium);
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    const header = page.locator("main header");
    for (const [name, path] of [
      ["Search", "/search"],
      ["Sign in", "/sign-in"],
      ["Join TNGO", "/sign-up"],
    ]) {
      const link = header.getByRole("link", { name, exact: true });
      assert.equal(await link.count(), 1);
      assert.equal(await link.getAttribute("href"), path);
      if (name === "Search") {
        const icon = link.locator("img.figmaExactAsset");
        assert.equal(await icon.getAttribute("srcset"), `${await icon.getAttribute("src")} 1x`);
      } else {
        assert.equal((await link.innerText()).trim(), name);
      }
    }
    assert.equal(await header.getByRole("img", { name: "TNGO", exact: true }).count(), 1);
  } finally {
    await browser.close();
  }
});
