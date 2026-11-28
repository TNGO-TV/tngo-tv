import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/community-verification"),
  evidence = resolve(root, "docs/testing/evidence/COMMUNITY-VERIFICATION");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{CommunityVerificationPanel}from'./app/account/community/verification-panel';import Page from './app/studio/community-verification/page';createRoot(document.getElementById('root')).render(location.pathname.startsWith('/studio')?<Page/>:<main className="communityProfilePage"><h1>Your community profile</h1><CommunityVerificationPanel/></main>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
});
const css = (
  await Promise.all(
    [
      "app/globals.css",
      "app/v11.css",
      "app/broadcast.css",
      "app/account/community/community.css",
      "app/studio/community-verification/verification-desk.css",
    ].map((p) => readFile(resolve(root, p), "utf8")),
  )
).join("\n");
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    env: { ...process.env, TMPDIR: scratch },
  }),
  results = [];
const base = {
  status: "not_requested",
  version: 0,
  requestedAt: null,
  reviewedAt: null,
  expiresAt: null,
  method: null,
};
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({
        timezoneId: "UTC",
        viewport: { width, height: 900 },
      }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    let verification = { ...base },
      memberHttp = 200,
      memberPostHttp = 200,
      deskHttp = 200,
      patches = [],
      posts = [],
      paginated = false,
      offsets = [];
    let requests = [
      {
        accountUserId: "fixture-member",
        displayName: "Range Member",
        status: "pending",
        version: 1,
        requestedAt: "2026-10-02T10:00:00Z",
        expiresAt: null,
      },
    ];
    await context.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/account/community-verification") {
        if (memberHttp !== 200)
          return route.fulfill({
            status: memberHttp,
            json: { message: "Temporarily unavailable." },
          });
        if (route.request().method() === "POST") {
          posts.push(route.request().postDataJSON());
          if (memberPostHttp !== 200)
            return route.fulfill({
              status: memberPostHttp,
              json: {
                code: "PROFILE_REQUIRED",
                message: "Save your private profile before requesting a review.",
              },
            });
          verification = { ...verification, status: "pending", version: verification.version + 1 };
        }
        return route.fulfill({
          json: { verification, profileScope: "a".repeat(64), participationOpen: false },
        });
      }
      if (path === "/api/studio/community-verification") {
        if (deskHttp !== 200)
          return route.fulfill({ status: deskHttp, json: { message: "Unavailable." } });
        if (route.request().method() === "PATCH") {
          const data = route.request().postDataJSON();
          patches.push(data);
          requests = requests.map((item) =>
            item.accountUserId === data.accountUserId
              ? {
                  ...item,
                  status: data.decision,
                  version: item.version + 1,
                  expiresAt: data.expiresAt || null,
                }
              : item,
          );
          return route.fulfill({ json: { success: true } });
        }
        if (paginated) {
          const offset = Number(new URL(route.request().url()).searchParams.get("offset") || 0);
          offsets.push(offset);
          return route.fulfill({
            json: {
              requests:
                offset === 0 ? requests.slice(0, 100) : [requests[99], ...requests.slice(100)],
              nextOffset: offset === 0 ? 100 : null,
            },
          });
        }
        return route.fulfill({ json: { requests } });
      }
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (["/account/community", "/studio/community-verification"].includes(path))
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5197/account/community");
    await page.getByRole("button", { name: "Request identity review", exact: true }).click();
    await page.getByRole("heading", { name: "Your request is with TNGO." }).waitFor();
    assert.deepEqual(posts.at(-1), { version: 0 });
    verification = { ...base };
    memberPostHttp = 409;
    await page.reload();
    await page.getByRole("button", { name: "Request identity review", exact: true }).click();
    await page.getByRole("status").filter({ hasText: "Save your private profile" }).waitFor();
    memberPostHttp = 200;
    for (const status of ["expired", "revoked", "rejected"]) {
      verification = { ...base, status, version: 3 };
      await page.reload();
      await page.getByRole("button", { name: "Request a new review" }).click();
      await page.getByRole("heading", { name: "Your request is with TNGO." }).waitFor();
      assert.deepEqual(posts.at(-1), { version: 3 });
    }
    verification = { ...base, status: "approved", version: 5, method: "assisted_identity_review" };
    await page.reload();
    await page.getByRole("heading", { name: "TNGO-assisted identity review completed" }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Request.*review/ }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `member-${width}.png`), fullPage: true });
    memberHttp = 503;
    await page.reload();
    await page.getByRole("button", { name: "Try again" }).waitFor();
    memberHttp = 200;
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("heading", { name: "TNGO-assisted identity review completed" }).waitFor();
    memberHttp = 401;
    await page.reload();
    await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
    assert.equal(await page.getByRole("button").count(), 0);
    await page.goto("http://127.0.0.1:5197/studio/community-verification");
    await page.getByLabel("Review reference", { exact: true }).waitFor();
    const record = page.getByRole("button", { name: "Record decision" });
    assert.equal(await record.isDisabled(), true);
    await page.getByLabel("Review reference", { exact: true }).fill("review-case-123");
    assert.equal(await record.isDisabled(), true);
    await page.getByLabel("Valid until").fill("2027-01-02T12:00");
    assert.equal(await record.isDisabled(), true);
    await page.getByRole("checkbox").check();
    assert.equal(await record.isEnabled(), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `desk-${width}.png`), fullPage: true });
    await record.click();
    await page.getByRole("button", { name: "Revoke verification" }).waitFor();
    assert.deepEqual(patches[0], {
      accountUserId: "fixture-member",
      version: 1,
      decision: "approved",
      method: "assisted_identity_review",
      evidenceReference: "review-case-123",
      expiresAt: "2027-01-02T12:00:00.000Z",
      confirmedCheck: true,
    });
    await page.getByRole("button", { name: "Revoke verification" }).click();
    await page.locator(".verificationStatus").filter({ hasText: "revoked" }).waitFor();
    assert.deepEqual(patches[1], {
      accountUserId: "fixture-member",
      version: 2,
      decision: "revoked",
    });
    for (const status of [401, 403, 503]) {
      deskHttp = status;
      await page.reload();
      await page
        .getByRole("status")
        .filter({
          hasText:
            status === 503
              ? "Member reviews could not be loaded."
              : "Sign in with your authorised TNGO owner account",
        })
        .waitFor();
      assert.equal(await page.getByRole("button", { name: "Record decision" }).count(), 0);
      deskHttp = 200;
      await page.getByRole("button", { name: "Refresh requests" }).click();
      await page.getByRole("heading", { name: "Range Member" }).waitFor();
    }
    paginated = true;
    requests = Array.from({ length: 101 }, (_, index) => ({
      accountUserId: `fixture-${index}`,
      displayName: `Member ${index}`,
      status: index === 100 ? "approved" : "rejected",
      version: 8,
      requestedAt: "2026-10-02T10:00:00Z",
      expiresAt: null,
    }));
    await page.reload();
    await page.getByRole("button", { name: "Load more requests" }).click();
    await page.getByRole("heading", { name: "Member 100", exact: true }).waitFor();
    assert.equal(await page.locator(".verificationReview").count(), 101);
    assert.equal(await page.getByRole("button", { name: "Load more requests" }).count(), 0);
    assert.deepEqual(offsets, [0, 100]);
    await page.getByRole("button", { name: "Revoke verification" }).click();
    await page.getByRole("button", { name: "Load more requests" }).waitFor();
    assert.deepEqual(patches.at(-1), {
      accountUserId: "fixture-100",
      version: 8,
      decision: "revoked",
    });
    await page.getByRole("button", { name: "Load more requests" }).click();
    const last = page
      .locator(".verificationReview")
      .filter({ has: page.getByRole("heading", { name: "Member 100", exact: true }) });
    await last.locator(".verificationStatus").filter({ hasText: "revoked" }).waitFor();
    assert.equal(await last.getByRole("button", { name: "Revoke verification" }).count(), 0);
    assert.deepEqual(errors, []);
    results.push({
      width,
      memberRequest: true,
      profileRequired: true,
      memberSignIn: true,
      errorRetry: true,
      reRequestExpiredRevokedRejected: true,
      approvedPrivateWording: true,
      approvalRequiredInputs: true,
      approvalPayload: true,
      revocation: true,
      desk401And403: true,
      paginationAndDeduplication: true,
      revocationBeyondFirstPage: true,
      noOverflow: true,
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
          "Actual member verification panel and owner verification desk with global styles; isolated API fixtures, no live requests or identity evidence",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, results }));
