import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  personalProfileFixture,
  personalOrigin,
} from "../../tests/helpers/personal-profile-fixture.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const scratch = resolve(root, ".sites-runtime/community-profile"),
  evidence = resolve(root, process.argv[2] || "docs/testing/evidence/NEXT15-PERSONAL-20261008");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/account/community/page';import{PolicyFooter}from'./app/legal/policy-footer';createRoot(document.getElementById('root')).render(<><Page/><PolicyFooter/></>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "fixture",
      setup(b) {
        b.onResolve({ filter: /site-header$/ }, () => ({ path: "header", namespace: "fixture" }));
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "header"
              ? `export const SiteHeader=()=>null;`
              : `import React from 'react';export default function Link(p){return <a {...p}/>}`,
        }));
      },
    },
  ],
});
const css = (
  await Promise.all(
    [
      "app/globals.css",
      "app/v11.css",
      "app/broadcast.css",
      "app/legal/legal.css",
      "app/account/community/community.css",
    ].map((p) => readFile(resolve(root, p), "utf8")),
  )
)
  .join("\n")
  .replace(/@import "tailwindcss"[^;]*;/, "");
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TNGO_CHROMIUM_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  env: { ...process.env, TMPDIR: process.env.TMPDIR || scratch },
});
const results = [];
try {
  for (const width of [390, 1440]) {
    const fixture = await personalProfileFixture(),
      context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: "block",
      }),
      page = await context.newPage(),
      errors = [],
      external = [],
      requests = [];
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => errors.push(e.message));
    let loseNextWrite = false;
    const session = async (account) => {
      await context.clearCookies();
      if (account)
        await context.addCookies([
          { name: "__session", value: "fixture_" + account, url: personalOrigin },
        ]);
    };
    await session("A");
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (url.origin !== personalOrigin) {
        external.push(url.origin);
        return route.abort();
      }
      if (path.startsWith("/api/") || path.startsWith("/viewers/")) {
        const response = await fixture.dispatch(
          new Request(req.url(), {
            method: req.method(),
            headers: await req.allHeaders(),
            ...(req.postDataBuffer() ? { body: req.postDataBuffer() } : {}),
          }),
        );
        requests.push({ path, method: req.method(), status: response.status });
        if (loseNextWrite && req.method() === "PUT") {
          loseNextWrite = false;
          return route.abort("failed");
        }
        return route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: Buffer.from(await response.arrayBuffer()),
        });
      }
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (
        ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(path)
      )
        return route.fulfill({
          contentType: "font/ttf",
          body: await readFile(resolve(root, "public" + path)),
        });
      if (path === "/account/community")
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
        });
      return route.fulfill({ status: 404, body: "Not found" });
    });
    const saved = () =>
      page
        .getByRole("status")
        .filter({ hasText: "Your private profile has been saved." })
        .waitFor();
    const save = () =>
      page.getByRole("button", { name: "Save private profile", exact: true }).click();
    const fontCheck = async () =>
      assert.ok(
        await page.evaluate(async () => {
          const faces = await Promise.all([
            document.fonts.load("400 16px Inter"),
            document.fonts.load('600 32px "Barlow Condensed"'),
          ]);
          await document.fonts.ready;
          return faces.every(
            (items) => items.length > 0 && items.every((face) => face.status === "loaded"),
          );
        }),
        "approved fonts must load before visual geometry",
      );
    try {
      const before = fixture.snapshot();
      await page.goto(personalOrigin + "/account/community");
      await page.getByLabel("Display name").waitFor();
      await fontCheck();
      assert.equal(await page.getByLabel("Display name").inputValue(), "");
      assert.equal(await page.getByLabel("A little about you").inputValue(), "");
      await page.getByLabel("Display name").fill("Range Member");
      await page.getByLabel("A little about you").fill("Private interest in sporting history.");
      await page.getByLabel("Shooting sports", { exact: true }).check();
      await save();
      await saved();
      assert.equal((await fixture.read()).profile.version, 1);
      assert.deepEqual(fixture.snapshot(), before);
      await page.reload();
      await page.getByLabel("Display name").waitFor();
      assert.equal(await page.getByLabel("Display name").inputValue(), "Range Member");
      assert.equal(await page.getByLabel("Shooting sports", { exact: true }).isChecked(), true);
      for (const label of [
        "Precision shooting",
        "Clay target sports",
        "Hunting & conservation",
        "History & collecting",
      ])
        await page.getByLabel(label, { exact: true }).check();
      assert.equal(
        await page.getByLabel("Design & craftsmanship", { exact: true }).isDisabled(),
        true,
      );
      await save();
      await saved();
      assert.equal((await fixture.read()).profile.interests.length, 5);

      const stale = await context.newPage();
      stale.setDefaultTimeout(5000);
      stale.on("pageerror", (e) => errors.push(e.message));
      await stale.goto(personalOrigin + "/account/community");
      await stale.getByLabel("Display name").fill("Stale private draft");
      await page.getByLabel("Display name").fill("Current saved name");
      await save();
      await saved();
      await stale.getByRole("button", { name: "Save private profile", exact: true }).click();
      await stale.getByRole("button", { name: "Reload saved profile" }).waitFor();
      assert.equal(
        await stale.getByRole("button", { name: "Save private profile", exact: true }).isDisabled(),
        true,
      );
      assert.equal(await stale.getByLabel("Display name").inputValue(), "Stale private draft");
      await stale.getByRole("button", { name: "Reload saved profile" }).click();
      await stale.waitForFunction(
        () => document.getElementById("community-name")?.value === "Current saved name",
      );
      await stale.close();

      fixture.failWrites(true);
      await page
        .getByLabel("A little about you")
        .fill("Keep my private draft after a temporary failure.");
      await save();
      await page
        .getByRole("status")
        .filter({ hasText: "Your profile could not be saved." })
        .waitFor();
      assert.equal(
        await page.getByLabel("A little about you").inputValue(),
        "Keep my private draft after a temporary failure.",
      );
      assert.equal((await fixture.read()).profile.bio, "Private interest in sporting history.");
      fixture.failWrites(false);
      await save();
      await saved();
      loseNextWrite = true;
      await page.getByLabel("A little about you").fill("Committed despite the lost reply.");
      await save();
      await page
        .getByRole("status")
        .filter({ hasText: /fetch|saved/i })
        .waitFor();
      assert.equal((await fixture.read()).profile.bio, "Committed despite the lost reply.");
      await save();
      await page.getByRole("button", { name: "Reload saved profile" }).click();
      await page.waitForFunction(
        () =>
          document.getElementById("community-bio")?.value === "Committed despite the lost reply.",
      );
      fixture.failReads(true);
      await page.reload();
      await page.getByRole("button", { name: "Try again", exact: true }).waitFor();
      fixture.failReads(false);
      await page.getByRole("button", { name: "Try again", exact: true }).click();
      await page.getByLabel("Display name").waitFor();

      // Change the cookie without remounting either form. Both pending actions still belong to A.
      await session("B");
      await page.getByRole("button", { name: "Request identity review", exact: true }).click();
      await page
        .getByRole("status")
        .filter({ hasText: "Your signed-in account changed." })
        .waitFor();
      assert.equal(
        fixture.raw.prepare("SELECT count(*) n FROM community_verifications").get().n,
        0,
      );
      await page.getByLabel("Display name").fill("Must never cross into B");
      await save();
      await page.getByRole("button", { name: "Reload saved profile" }).waitFor();
      assert.equal(await page.locator("form").count(), 0);
      assert.equal((await fixture.read("B")).profile.version, 0);
      await page.getByRole("button", { name: "Reload saved profile" }).click();
      await page.getByLabel("Display name").waitFor();
      assert.equal(await page.getByLabel("Display name").inputValue(), "");
      await page.getByLabel("Display name").fill("Second private member");
      await save();
      await saved();
      assert.equal((await fixture.read()).profile.displayName, "Current saved name");
      assert.equal((await fixture.read("B")).profile.displayName, "Second private member");

      await session("A");
      await page.reload();
      await page.getByLabel("Display name").waitFor();
      await page.getByRole("button", { name: "Request identity review", exact: true }).click();
      await page.getByRole("heading", { name: "Your request is with TNGO." }).waitFor();
      await fixture.deps.reviewCommunityVerification(
        "clerk:user_personalA",
        "clerk:user_fixtureReviewer",
        {
          version: 1,
          decision: "approved",
          method: "assisted_identity_review",
          evidenceReference: "fixture_review_opaque",
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
          confirmedCheck: true,
        },
      );
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await page
        .getByRole("heading", { name: "TNGO-assisted identity review completed" })
        .waitFor();
      await fixture.deps.reviewCommunityVerification(
        "clerk:user_personalA",
        "clerk:user_fixtureReviewer",
        { version: 2, decision: "revoked" },
      );
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await page.getByRole("heading", { name: "Your verification is no longer active." }).waitFor();
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /fixture_review_opaque|fixtureReviewer/,
      );
      assert.equal(fixture.raw.prepare("SELECT count(*) n FROM newsletter_preferences").get().n, 0);
      await fontCheck();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.screenshot({ path: resolve(evidence, `profile-${width}.png`), fullPage: true });

      fixture.revoked.add("fixture_A");
      await page.getByLabel("A little about you").fill("Revoked session draft");
      await save();
      await page.getByRole("heading", { name: "Your profile belongs to you." }).waitFor();
      assert.equal(await page.locator("form").count(), 0);
      assert.notEqual(
        (await fixture.deps.getCommunityProfile("clerk:user_personalA")).bio,
        "Revoked session draft",
      );
      await session(null);
      await page.reload();
      await page.getByRole("heading", { name: "Your profile belongs to you." }).waitFor();
      assert.equal(await page.locator("form").count(), 0);
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /Current saved name|Committed despite/,
      );
      for (const slug of ["unknown-personal", "Current%20saved%20name", "clerk%3Auser_personalA"]) {
        const response = await page.goto(personalOrigin + "/viewers/" + slug);
        assert.equal(response.status(), 404);
        assert.equal(await page.locator("body").innerText(), "Not found");
      }
      assert.deepEqual(external, []);
      assert.deepEqual(errors, []);
      results.push({
        width,
        passed: true,
        saveReload: true,
        privateDefaultNoConsentOrGrants: true,
        interestLimit: true,
        staleWriteAndReload: true,
        failedWriteDraftRecovery: true,
        lostReplyRecovery: true,
        failedReadRecovery: true,
        accountSwitchDraftAndReviewRejected: true,
        otherAccountIsolated: true,
        explicitVerificationRevocation: true,
        revokedSessionWriteRejected: true,
        signedOutNoDisclosure: true,
        unknownPersonalPublicRoute404: true,
        approvedFontsLoaded: true,
        noOverflow: true,
        requests,
      });
    } catch (error) {
      results.push({ width, passed: false, error: error.message, pageErrors: errors, external });
      await page.screenshot({ path: resolve(evidence, `failure-${width}.png`), fullPage: true });
      throw error;
    } finally {
      await context.close();
      fixture.close();
    }
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual Personal page/form/verification panel, global styles, bundled fonts and policy footer; actual current request/session boundary and service handlers with migrated isolated SQLite. Clerk provider responses and header/Link rendering are injected. Every request is intercepted; only synthetic loopback fixture traffic allowed. No live identities, database, credentials, provider calls or production deployment.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(
  JSON.stringify({ passed: true, widths: results.map((r) => r.width), checks: results.length }),
);
