import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import test from "node:test";
import { Parser } from "htmlparser2";
import { Response as CacheResponse } from "miniflare";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { load } from "./helpers/studios-fixture.mjs";

function scripts(html) {
  const tags = [];
  const parser = new Parser({
    onopentag(name, attrs) {
      if (name === "script") tags.push(attrs);
    },
  });
  parser.end(html);
  return tags;
}
function nonce(response) {
  const policy = response.headers
    .get("content-security-policy")
    ?.split(";")
    .find((x) => x.trimStart().startsWith("script-src "));
  assert.ok(policy);
  assert.ok(!policy.includes("'unsafe-inline'"));
  return policy.match(/'nonce-([^']+)'/)?.[1];
}
test(
  "built pages serve nonce-protected executable scripts and each cache delivery gets a new nonce",
  { timeout: 180000 },
  async (t) => {
    const runtime = await publicWorker(t, {
      TNGO_CLERK_ENABLED: "true",
      CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
      CLERK_SECRET_KEY: "sk_test_fixture",
    });
    const origin = "https://tngo.tv";
    const read = async (path) =>
      runtime.dispatchFetch(origin + path, {
        headers: { accept: "text/html" },
        redirect: "manual",
      });
    const db = await runtime.getD1Database("DB");
    await db
      .prepare(
        "INSERT INTO news_articles(slug,series,source_row_id,headline,edition_date,published_at,updated_at,state) VALUES(?,?,?,?,?,?,?,?)",
      )
      .bind(
        "nonce-fixture",
        "Monday MUSE",
        "local-fixture",
        "Fixture",
        "2026-01-01",
        "2026-01-01",
        "2026-01-01",
        "Published",
      )
      .run();

    const first = await read("/legal");
    const firstNonce = nonce(first);
    assert.ok(firstNonce);
    await first.text();
    const file = (await readdir("dist/client/assets")).find((name) =>
      /^brands-first-paint-\d+\.json$/.test(name),
    );
    const build = file.match(/\d+/)[0] + "-nonce-v1";
    const { publicPageKey } = await load(
      "worker/public-page-cache.ts",
      await load("app/viewport.ts"),
    );
    const key = publicPageKey(new Request(origin + "/legal"), build, "static");
    const cache = (await runtime.getCaches()).default;
    const stored = await cache.match(key.url);
    assert.ok(stored, "render copy exists in the Worker cache");
    const storedNonce = stored.headers.get("x-tngo-render-nonce");
    assert.ok(storedNonce);
    assert.notEqual(storedNonce, firstNonce);
    const cachedHtml = (await stored.text()).replace(
      "</body>",
      '<script data-untagged></script><script nonce="unrelated" data-other></script></body>',
    );
    await cache.put(key.url, new CacheResponse(cachedHtml, { headers: stored.headers }));
    const nonces = new Set([firstNonce]);
    for (let i = 0; i < 2; i++) {
      const hit = await read("/legal");
      assert.equal(hit.headers.get("x-tngo-edge"), "hit");
      assert.equal(hit.headers.get("x-tngo-render-nonce"), null);
      const delivery = nonce(hit);
      assert.ok(delivery);
      assert.notEqual(delivery, storedNonce);
      assert.ok(!nonces.has(delivery));
      nonces.add(delivery);
      const elements = scripts(await hit.text());
      assert.ok(elements.some((s) => s.nonce === delivery));
      assert.equal(elements.find((s) => "data-untagged" in s).nonce, undefined);
      assert.equal(elements.find((s) => "data-other" in s).nonce, "unrelated");
      assert.ok(elements.every((s) => s.nonce !== storedNonce));
    }
    await cache.delete(key.url);
    const pages = (await readdir("app", { recursive: true })).filter((file) =>
      /(?:^|\/)page\.tsx$/.test(file),
    );
    const paths = new Set([
      "/news/nonce-fixture",
      ...pages.map(
        (file) =>
          "/" +
          file
            .split("/")
            .slice(0, -1)
            .filter((s) => !s.startsWith("("))
            .map((s) => (s.includes("[") ? "fixture" : s))
            .join("/"),
      ),
    ]);
    for (const path of paths) {
      const response = await read(path);
      if (!response.headers.get("content-type")?.includes("text/html")) {
        await response.arrayBuffer();
        continue;
      }
      const elements = scripts(await response.text());
      for (const script of elements) {
        if (script.src) continue;
        // News structured data is a JSON data block. Only executable inline scripts require a nonce.
        if (script.type === "application/ld+json") continue;
        assert.ok(script.nonce, path);
        assert.equal(script.nonce, nonce(response), path);
      }
    }
    const browser = await chromium.launch({
      executablePath:
        process.env.CHROMIUM_PATH ||
        (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
      args: ["--no-sandbox"],
    });
    t.after(() => browser.close());
    const context = await browser.newContext();
    await context.addInitScript(() => {
      window.cspViolations = [];
      document.addEventListener("securitypolicyviolation", (e) =>
        window.cspViolations.push(e.effectiveDirective),
      );
    });
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      const response = await runtime.dispatchFetch(req.url(), {
        method: req.method(),
        headers: req.headers(),
        redirect: "manual",
      });
      const headers = Object.fromEntries(response.headers);
      delete headers["content-encoding"];
      delete headers["content-length"];
      await route.fulfill({
        status: response.status,
        headers,
        body: Buffer.from(await response.arrayBuffer()),
      });
    });
    for (const path of ["/brands", "/sign-in", "/sign-up"]) {
      const page = await context.newPage();
      assert.equal((await page.goto(origin + path, { waitUntil: "load" })).status(), 200);
      if (path === "/brands")
        await page.locator("#brands-root dialog.age[open]").waitFor({ state: "attached" });
      else if (path === "/sign-in")
        await page.locator(".signInFrameCard").first().waitFor({ state: "attached" });
      else await page.locator("input").first().waitFor({ state: "attached" });
      await page.waitForLoadState("networkidle");
      assert.deepEqual(await page.evaluate(() => window.cspViolations), [], path);
      await page.close();
    }
  },
);
