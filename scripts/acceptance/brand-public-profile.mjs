import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd();
const scratch = resolve(root, ".sites-runtime/brand-public-profile");
const evidence = resolve(root, "docs/testing/evidence/BRAND-PROFILES");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import Profile from './app/brand-studio/brand-public-profile';const viewer=location.search.includes('viewer');createRoot(document.getElementById('root')).render(<main className="bsShell" style={{display:'block',padding:16}}><Profile channelSlug="fixture-brand" canEdit={!viewer} isOwner={!viewer}/></main>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  env: { ...process.env, TMPDIR: scratch },
});
const results = [];
try {
  for (const width of [390, 1440]) {
    let draft = {
      description: "Fixture manufacturer profile",
      officialContactUrl: "https://example.com/contact",
      recipients: [{ id: "sales", label: "Sales", email: "sales@example.com" }],
    };
    let version = 1,
      published = false,
      ready = false,
      conflict = false;
    const requests = [],
      errors = [];
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      errors.push(error.message);
      console.error(error.message);
    });
    const profile = () => ({
      version,
      status: published ? "published" : "draft",
      draft,
      published,
      artwork: ["logo_on_light", "channel_hero", "channel_hero_mobile"].map((slot) => ({
        slot,
        ready: slot !== "channel_hero_mobile" || ready,
      })),
    });
    await context.route("**/*", async (route) => {
      const request = route.request(),
        path = new URL(request.url()).pathname;
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css")
        return route.fulfill({
          contentType: "text/css",
          body: await readFile(resolve(root, "app/brand-studio/studio-tools.css")),
        });
      if (path === "/fixture")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      if (path.startsWith("/api/")) {
        if (request.method() === "POST") {
          const body = request.postDataJSON();
          requests.push({ path, body });
          if (conflict) {
            conflict = false;
            version++;
            return route.fulfill({ status: 409, json: { message: "Fixture concurrent edit" } });
          }
          assert.equal(body.expectedVersion, version);
          if (body.action) published = body.action === "publish";
          else
            draft = {
              description: body.description,
              officialContactUrl: body.officialContactUrl,
              recipients: body.recipients,
            };
          version++;
        }
        return route.fulfill({ json: { profile: profile() } });
      }
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5198/fixture");
    await page
      .getByLabel(/Brand description/i)
      .waitFor({ timeout: 10000 })
      .catch(async (reason) => {
        console.error(await page.locator("body").innerText());
        throw reason;
      });
    assert.equal(requests.length, 0);
    await page.getByLabel(/Brand description/i).fill("Prepared fixture profile");
    await page.getByRole("button", { name: "Save profile draft" }).click();
    await page.getByRole("status").filter({ hasText: "Draft saved" }).waitFor();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.description, "Prepared fixture profile");
    assert.deepEqual(requests[0].body.recipients, draft.recipients);
    assert.equal(published, false);
    await page
      .getByLabel(/Official channel authorship disclosure/i)
      .fill("Official channel supplied by fixture manufacturer.");
    await page.getByLabel(/I reviewed the saved profile/i).check();
    assert.equal(
      await page.getByRole("button", { name: "Publish reviewed profile" }).isDisabled(),
      true,
    );
    ready = true;
    await page.getByRole("button", { name: "Refresh saved version and artwork" }).click();
    await page.getByRole("status").filter({ hasText: "Saved version refreshed" }).waitFor();
    await page.getByLabel(/I reviewed the saved profile/i).check();
    assert.equal(
      await page.getByRole("button", { name: "Publish reviewed profile" }).isEnabled(),
      true,
    );
    await page.getByRole("button", { name: "Publish reviewed profile" }).click();
    await page.getByRole("status").filter({ hasText: "Reviewed profile published" }).waitFor();
    assert.equal(requests.length, 2);
    assert.equal(requests[1].body.action, "publish");
    assert.equal(
      requests[1].body.officialChannelDisclosure,
      "Official channel supplied by fixture manufacturer.",
    );
    assert.equal(published, true);
    conflict = true;
    await page.getByLabel(/Brand description/i).fill("Keep this draft after conflict");
    await page.getByRole("button", { name: "Save profile draft" }).click();
    await page.getByRole("alert").filter({ hasText: "saved profile changed" }).waitFor();
    assert.equal(
      await page.getByLabel(/Brand description/i).inputValue(),
      "Keep this draft after conflict",
    );
    assert.equal(await page.getByRole("button", { name: "Save profile draft" }).isDisabled(), true);
    await page.getByRole("button", { name: "Refresh saved version and artwork" }).click();
    await page.getByRole("status").filter({ hasText: "Saved version refreshed" }).waitFor();
    assert.equal(
      await page.getByLabel(/Brand description/i).inputValue(),
      "Keep this draft after conflict",
    );
    assert.equal(
      await page.getByRole("button", { name: "Publish reviewed profile" }).isDisabled(),
      true,
    );
    await page.getByText(`Compare with saved version ${version}`, { exact: true }).click();
    assert.equal(
      await page.getByText("Prepared fixture profile", { exact: true }).isVisible(),
      true,
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `owner-${width}.png`), fullPage: true });
    await page.goto("http://127.0.0.1:5198/fixture?viewer");
    await page.getByLabel(/Brand description/i).waitFor();
    assert.equal(await page.getByLabel(/Brand description/i).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Save profile draft" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Publish reviewed profile" }).count(), 0);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: resolve(evidence, `viewer-${width}.png`), fullPage: true });
    results.push({
      width,
      draftPayload: true,
      noAutomaticPublication: true,
      explicitOwnerPublication: true,
      requiredArtworkSlots: 3,
      missingMobileHeroBlocksPublication: true,
      conflictRetainsDraft: true,
      refreshRetainsDraft: true,
      savedVersionComparison: true,
      viewerReadOnly: true,
      noHorizontalOverflow: true,
      consoleErrors: errors,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual brand-public-profile component and existing Studio CSS; intercepted local fixture APIs only, no production requests or publication",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ widths: results.length, passed: true }));
