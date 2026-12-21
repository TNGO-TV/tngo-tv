// Built application + disposable migrated D1 + per-run isolated Trigger identities only.
import "./dashboard-hardening-data.test.mjs";
import "./dashboard-hardening-appearance.test.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import { expect } from "playwright/test";
import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { launchBrowser } from "../support/browser.mjs";
import { startDashboardWorker } from "./dashboard-hardening-worker.mjs";
const map = JSON.parse(await readFile("tests/fixtures/pages/routes.json", "utf8")).pages;
const owner = { id: "fixture_owner", email: "owner@tngo.test" };
const brand = {
  route: "/brand-studio",
  identity: owner,
  fixture: "tests/fixtures/pages/brand-studio.sql",
  checkPath: "/brand-studio?channel=pof-usa",
};
const boundaryIdentities = [
  { route: "/brand-studio", identity: { id: "fixture_brand_viewer", email: "viewer@tngo.test" } },
  { route: "/brand-studio", identity: { id: "fixture_outsider", email: "outsider@tngo.test" } },
];
const publicPaths = [
  "/",
  "/watch",
  "/academy",
  "/news",
  "/shop",
  "/social",
  "/brands/berger-bullets",
  "/contact",
];
const dashboardPaths = [
  brand,
  { ...brand, route: "/channel-studio", checkPath: "/channel-studio?channel=pof-usa" },
  map["/studio"],
  map["/account"],
  ...Object.values(map).filter((entry) => entry.route.startsWith("/account/")),
];
const entries = [
  ...publicPaths.map((route) => ({
    ...(map[route] ?? {}),
    route,
    identity: undefined,
    signedOut: true,
  })),
  ...dashboardPaths,
];
const engineName = process.argv.find((arg) => arg.startsWith("--browser="))?.split("=")[1];
const selectedWidth = Number(process.argv.find((arg) => arg.startsWith("--width="))?.split("=")[1]);
assert.ok(!engineName || ["chromium", "firefox", "webkit"].includes(engineName));
assert.ok(!selectedWidth || [390, 1440, 1920].includes(selectedWidth));
const selectedRoute = process.argv.find((arg) => arg.startsWith("--route="))?.slice(8);
assert.ok(!selectedRoute || entries.some((entry) => entry.route === selectedRoute));
const receipt = [];
await mkdir("artifacts/dashboard-hardening", { recursive: true });
test(
  "dashboard hardening: real routes, navigation and WCAG 2.1 AA",
  { timeout: 1200000 },
  async (t) => {
    const worker = await startDashboardWorker(
      process.cwd(),
      [
        ...entries,
        ...boundaryIdentities,
        { route: "/brand-studio/report", fixture: "tests/browser/dashboard-hardening-fixture.sql" },
      ],
      {},
      {
        localStripe: {
          bindings: {
            STRIPE_TEST_CHECKOUT_ENABLED: "true",
            STRIPE_TEST_SECRET_KEY: "sk_test_" + randomBytes(18).toString("hex"),
          },
          respond(request) {
            assert.equal(request.method, "GET");
            assert.equal(new URL(request.url).pathname, "/v1/invoices");
            return Response.json({ data: [], has_more: false });
          },
        },
      },
    );
    t.after(() => worker.close());
    for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
      if (engineName && name !== engineName) continue;
      await t.test(name, async (t) => {
        const browser =
          name === "chromium"
            ? await launchBrowser(engine, { timeout: 30000, ...worker.browserOptions })
            : await engine.launch({ timeout: 30000, ...worker.crossBrowserOptions });
        t.after(() => browser.close());
        for (const width of selectedWidth ? [selectedWidth] : [1440, 390]) {
          await t.test(`${width} protected compatibility boundary`, async () => {
            const proofs = [];
            for (const [label, identity, channel, expected] of [
              ["signed-out", null, "pof-usa", 307],
              ["unauthorized", boundaryIdentities[1].identity, "pof-usa", 404],
              ["assigned-viewer", boundaryIdentities[0].identity, "pof-usa", 307],
              ["other-channel", boundaryIdentities[0].identity, "archon-firearms", 404],
            ]) {
              const context = await browser.newContext({
                ignoreHTTPSErrors: true,
                viewport: { width, height: width === 390 ? 844 : 900 },
              });
              try {
                await worker.configure(context, {
                  route: "/brand-studio",
                  identity,
                  signedOut: !identity,
                });
                const response = await worker
                  .request(context)
                  .get(worker.origin + "/brand-studio?channel=" + channel, { maxRedirects: 0 });
                assert.equal(response.status(), expected, label);
                const body = await response.text();
                assert.ok(
                  !body.includes('class="execDashboard'),
                  label + " must not render a duplicate/protected workspace",
                );
                const location = response.headers().location;
                if (label === "signed-out")
                  assert.equal(new URL(location, worker.origin).pathname, "/sign-in");
                if (label === "assigned-viewer") {
                  assert.equal(new URL(location, worker.origin).pathname, "/channel-studio");
                  assert.equal(new URL(location, worker.origin).search, "?channel=pof-usa");
                  const page = await context.newPage();
                  const landed = await page.goto(worker.origin + "/brand-studio?channel=pof-usa", {
                    waitUntil: "networkidle",
                  });
                  assert.equal(landed.status(), 200);
                  assert.equal(new URL(page.url()).pathname, "/channel-studio");
                  await expect(page.getByLabel("Reporting period")).toBeVisible();
                }
                proofs.push({ label, status: response.status(), location: location ?? null });
              } finally {
                await context.close();
              }
            }
            await writeFile(
              `artifacts/dashboard-hardening/${name}-${width}-entry-boundary.json`,
              JSON.stringify(proofs, null, 2),
            );
          });
          for (const entry of entries.filter(
            (entry) => !selectedRoute || entry.route === selectedRoute,
          ))
            await t.test(`${width} ${entry.route}`, async () => {
              const context = await browser.newContext({
                ignoreHTTPSErrors: true,
                viewport: { width, height: width === 390 ? 844 : 900 },
                reducedMotion: "reduce",
              });
              const errors = [],
                failures = [],
                publicMediaRequests = [];
              const record = { browser: name, width, route: entry.route, checks: [] };
              receipt.push(record);
              try {
                if (publicPaths.includes(entry.route)) {
                  record.authenticated = worker.hasIdentity(entry);
                  assert.equal(record.authenticated, false, "Public journeys must be signed out");
                }
                await worker.configure(context, entry);
                await context.addCookies([{ name: "tngo_age", value: "1", url: worker.origin }]);
                const page = await context.newPage();
                page.on("request", (request) => {
                  if (
                    /^\/api\/v1\/channels\/[^/]+\/official-media$/.test(
                      new URL(request.url()).pathname,
                    )
                  )
                    publicMediaRequests.push(new URL(request.url()).pathname);
                });
                page.on("pageerror", (error) => errors.push(error.message));
                page.on("console", (message) => {
                  if (message.type() === "error") errors.push(message.text());
                });
                page.on("response", (response) => {
                  if (response.url().startsWith(worker.origin) && response.status() >= 400)
                    failures.push(`${response.status()} ${new URL(response.url()).pathname}`);
                });
                const response = await page.goto(worker.origin + (entry.checkPath ?? entry.route), {
                  waitUntil: "networkidle",
                });
                record.status = response.status();
                async function inspect(state) {
                  // Snapshot real app errors before Playwright screenshot() and axe-core
                  // inject temporary un-nonced <style> elements (which WebKit reports under strict style-src).
                  const pageErrors = [...errors];
                  await page.screenshot({
                    path: `artifacts/dashboard-hardening/${name}-${width}-${entry.route.replaceAll("/", "_")}-${state}.png`,
                    fullPage: true,
                  });
                  const geometry = await page.evaluate(() => {
                    const visible = (element) => {
                      const r = element.getBoundingClientRect();
                      const s = getComputedStyle(element);
                      return (
                        r.width > 0 &&
                        r.height > 0 &&
                        s.visibility !== "hidden" &&
                        !element.closest("dialog:not([open])")
                      );
                    };
                    const siteHeader = document.querySelector("header.tngoHeader");
                    // Operations routes omit the public header. Only a visible header occupies space.
                    const header =
                      siteHeader && visible(siteHeader)
                        ? Math.max(
                            siteHeader.getBoundingClientRect().bottom,
                            Number.parseFloat(
                              getComputedStyle(siteHeader).getPropertyValue("--site-header-height"),
                            ) || 0,
                          )
                        : 0;
                    return {
                      overflow: document.documentElement.scrollWidth > innerWidth + 1,
                      clipped: [
                        ...document.querySelectorAll(".execSidebarHeading,.operationsSidebarHead"),
                      ]
                        .filter(visible)
                        .some((el) => el.getBoundingClientRect().top < Math.max(0, header) - 1),
                      titleClipped: [
                        ...document.querySelectorAll(".execDashboard h1,.operationsStudio h1"),
                      ]
                        .filter(visible)
                        .some((title) => {
                          const bars = [
                            ...document.querySelectorAll(".execMobileBar,.operationsMobileBar"),
                          ].filter(visible);
                          const edge = Math.max(
                            header,
                            ...bars.map((bar) => bar.getBoundingClientRect().bottom),
                          );
                          return title.getBoundingClientRect().top < edge - 1;
                        }),
                      distorted: [...document.querySelectorAll("svg[viewBox]")]
                        .filter(visible)
                        .filter((el) => {
                          const box = el.viewBox.baseVal;
                          const rect = el.getBoundingClientRect();
                          return (
                            box.width &&
                            box.height &&
                            Math.abs(rect.width / rect.height - box.width / box.height) > 0.1 &&
                            el.getAttribute("preserveAspectRatio") === "none"
                          );
                        }).length,
                    };
                  });
                  const axe = await new AxeBuilder({ page })
                    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
                    .analyze();
                  errors.length = pageErrors.length;
                  const violations = axe.violations
                    .filter((v) => ["critical", "serious"].includes(v.impact))
                    .map((v) => ({
                      id: v.id,
                      impact: v.impact,
                      nodes: v.nodes.map((n) => n.target),
                    }));
                  record.checks.push({
                    state,
                    geometry,
                    violations,
                    errors: pageErrors,
                    failures: [...failures],
                  });
                }
                await inspect("entry");
                record.landedPath = new URL(page.url()).pathname;
                if (entry.route === "/brand-studio") {
                  assert.equal(record.landedPath, "/channel-studio");
                  assert.equal(new URL(page.url()).searchParams.get("channel"), "pof-usa");
                  await expect(page.getByLabel("Reporting period")).toBeVisible();
                }
                if (publicPaths.includes(entry.route)) {
                  assert.equal(
                    record.landedPath,
                    entry.route,
                    "Public route must not redirect into authentication",
                  );
                }
                if (response.status() === 200 && entry.route === "/channel-studio") {
                  for (const days of ["7", "30"]) {
                    await page.getByLabel("Reporting period").selectOption(days);
                    await expect(
                      page.locator(".execMetrics article").first().locator("strong"),
                    ).toHaveText(days === "7" ? "20" : "24");
                    await page.waitForLoadState("networkidle");
                    await inspect(`period-${days}`);
                  }
                  const nav = page.locator(".execSidebar .execNavigation");
                  const names = await nav.locator("button[aria-pressed]").allTextContents();
                  for (const tab of names) {
                    if (width < 1024)
                      await page.getByRole("button", { name: "Open workspace menu" }).click();
                    if (width < 1024 && tab === names[0]) await inspect("workspace-menu");
                    const activeNav = width < 1024 ? page.locator("dialog[open] nav") : nav;
                    await activeNav.getByRole("button", { name: tab, exact: true }).click();
                    await page.waitForLoadState("networkidle");
                    if (tab === "Appearance") {
                      await expect(
                        page.getByText(
                          "Released customer videos will be available after this public profile is published. Saved selections are retained.",
                          { exact: true },
                        ),
                      ).toBeVisible();
                      assert.deepEqual(
                        publicMediaRequests,
                        [],
                        "Unpublished profile must not request public media",
                      );
                      record.unpublishedPublicMediaRequests = publicMediaRequests.length;
                    }
                    await inspect(`tab-${tab.replaceAll(".", "")}`);
                  }
                }
                if (response.status() === 200 && entry.route === "/channel-studio") {
                  for (const [action, drawer] of [
                    ["+ Upload Video", "Upload films & Stories"],
                    ["+ New Flare", "Post a Flare"],
                  ]) {
                    if (width < 1024)
                      await page.getByRole("button", { name: "Open workspace menu" }).click();
                    const nav =
                      width < 1024
                        ? page.locator("dialog[open] nav")
                        : page.locator(".execSidebar nav");
                    await nav.getByRole("button", { name: "Overview", exact: true }).click();
                    await page.getByRole("button", { name: action, exact: true }).click();
                    await expect(
                      page
                        .locator("details[open]")
                        .filter({ has: page.locator("summary", { hasText: drawer }) }),
                    ).toBeVisible();
                    await inspect(action.includes("Upload") ? "upload-action" : "flare-action");
                  }
                }
                if (response.status() === 200 && entry.route === "/studio") {
                  const nav = page.getByRole("navigation", {
                    name: "Operations Studio areas",
                    includeHidden: true,
                  });
                  const links = await nav.locator("a").evaluateAll((nodes) =>
                    nodes.map((n) => ({
                      href: n.getAttribute("href"),
                      name: n.textContent.trim(),
                    })),
                  );
                  for (const link of links) {
                    if (width < 1024 && !(await nav.isVisible()))
                      await page.getByRole("button", { name: "Menu", exact: true }).click();
                    await Promise.all([
                      page.waitForURL(worker.origin + link.href),
                      nav.getByRole("link", { name: link.name, exact: true }).click(),
                    ]);
                    await page.waitForLoadState("networkidle");
                    assert.equal(new URL(page.url()).pathname, link.href);
                    await inspect(`tab-${link.href.split("/").at(-1)}`);
                  }
                }
                if (response.status() === 200 && entry.route === "/account") {
                  const links = await page
                    .locator('.execSidebar nav a[href^="/account/"]')
                    .evaluateAll((nodes) =>
                      nodes.map((node) => ({
                        href: node.getAttribute("href"),
                        name: node.textContent.trim(),
                      })),
                    );
                  for (const link of links) {
                    if (width < 1024)
                      await page.getByRole("button", { name: "Open workspace menu" }).click();
                    const nav =
                      width < 1024
                        ? page.locator("dialog[open] nav")
                        : page.locator(".execSidebar nav");
                    await Promise.all([
                      page.waitForURL(worker.origin + link.href),
                      nav.getByRole("link", { name: link.name, exact: true }).click(),
                    ]);
                    await page.waitForLoadState("networkidle");
                    await inspect(`sidebar-${link.href.split("/").at(-1)}`);
                  }
                }
                if (response.status() === 200 && publicPaths.includes(entry.route)) {
                  // Browse only: expand navigation disclosures; never submit commerce forms.
                  const disclosures = page.locator("header button[aria-expanded]:visible");
                  for (let i = 0; i < (await disclosures.count()); i++) {
                    const button = disclosures.nth(i);
                    await button.click();
                    await inspect(`navigation-${i}`);
                    await page.keyboard.press("Escape");
                    if ((await button.getAttribute("aria-expanded")) === "true")
                      await button.click();
                  }
                  const footer = page.locator("footer").last();
                  const hrefs = await footer
                    .locator('a[href^="/"]')
                    .evaluateAll((nodes) => [...new Set(nodes.map((n) => n.getAttribute("href")))]);
                  for (const href of hrefs) {
                    const result = await worker.request(context).get(worker.origin + href);
                    assert.ok(result.status() < 400, `Footer ${href}: ${result.status()}`);
                  }
                  if (hrefs.length) {
                    await Promise.all([
                      page.waitForURL(worker.origin + hrefs[0]),
                      footer.locator(`a[href="${hrefs[0]}"]`).first().click(),
                    ]);
                    await page.waitForLoadState("networkidle");
                    assert.equal(
                      new URL(page.url()).pathname,
                      new URL(hrefs[0], worker.origin).pathname,
                    );
                  }
                }
                assert.equal(record.status, 200, `${entry.route} HTTP status`);
                assert.deepEqual(errors, [], "Console/page errors");
                assert.deepEqual(failures, [], "Failed application requests");
                for (const check of record.checks) {
                  assert.equal(
                    check.geometry.overflow,
                    false,
                    `${check.state} horizontal overflow`,
                  );
                  assert.equal(check.geometry.clipped, false, `${check.state} sidebar clipping`);
                  assert.equal(check.geometry.distorted, 0, `${check.state} distorted SVG`);
                  assert.equal(
                    check.geometry.titleClipped,
                    false,
                    `${check.state} clipped dashboard title`,
                  );
                  assert.deepEqual(
                    check.violations,
                    [],
                    `${check.state} critical/serious WCAG 2.1 AA`,
                  );
                }
              } catch (error) {
                record.error = String(error);
                throw error;
              } finally {
                await context.close();
                await writeFile(
                  `artifacts/dashboard-hardening/${name}-${width}${selectedRoute ? "-" + selectedRoute.replaceAll("/", "_") : ""}.json`,
                  JSON.stringify(
                    receipt.filter((record) => record.browser === name && record.width === width),
                    null,
                    2,
                  ),
                );
              }
            });
        }
      });
    }
  },
);
