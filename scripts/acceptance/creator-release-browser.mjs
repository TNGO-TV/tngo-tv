import { transpileFixture } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { build } from "esbuild";
import { load as loadModule } from "../../tests/helpers/studios-fixture.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
const { releasedFixture } = await import(
  process.env.TNGO_CREATOR_FIXTURE_MODULE || "../../tests/helpers/creator-release-fixture.mjs"
);
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const cleanup = [],
  output = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR ||
      "docs/testing/evidence/NEXT15-TEMPLATES-20261008/creator-release-custody-browser",
  );
await mkdir(output, { recursive: true });
async function load(file, deps = {}) {
  const ast = ts.createSourceFile(
    file,
    await readFile(resolve(root, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__release_browser_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    "const {" +
      Object.keys(globalThis[key]).join(",") +
      "}=globalThis[" +
      JSON.stringify(key) +
      "];\n" +
      body,
    {
      fileName: file,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
let f,
  publicData,
  release,
  playback,
  captions,
  pageComponent,
  bundle,
  tokenRequests = 0,
  actor = "owner@fixture.test";
async function setup(custody) {
  f = await releasedFixture({ after: (fn) => cleanup.push(fn) }, { custody });
  publicData = await loadModule("lib/server/public-creator-film.ts", {
    ...f.deps,
    ...f.creators,
    ...f.short,
    streamPlaybackConfigured: () => true,
  });
  const owner = await loadModule("lib/server/studio.ts", {
    ...f.deps,
    requireActor: () => ({ actor, response: null }),
  });
  release = await loadModule("app/api/studio/creator-submissions/[submissionId]/release/route.ts", {
    ...f.deps,
    ...f.publication,
    ...owner,
  });
  playback = await loadModule("app/api/v1/creator-films/[itemId]/playback/route.ts", {
    ...publicData,
    createStreamPlaybackToken: async () => {
      tokenRequests++;
      return "fixture-signed-token";
    },
    streamSignedHlsUrl: (token) => "https://playback.fixture.invalid/" + token + "/manifest.m3u8",
  });
  captions = await loadModule("app/api/v1/creator-films/[itemId]/captions/route.ts", publicData);
  const Link = ({ children, ...props }) => React.createElement("a", props, children);
  const films = await load("app/creators/[slug]/creator-films.tsx", { Link });
  pageComponent = await load("app/creators/[slug]/page.tsx", {
    ...(await load("app/manufacturers/brand-social-links.tsx", {
      useEffect: React.useEffect,
      useState: React.useState,
      styles: {},
    })),
    ...publicData,
    ...f.creators,
    ...films,
    Link,
    notFound: () => {
      throw Object.assign(Error("not found"), { status: 404 });
    },
  });
  bundle = await build({
    stdin: {
      contents:
        'import React from"react";import{createRoot}from"react-dom/client";import{CreatorReleasePanel}from"./app/brand-studio/creator-release-panel";createRoot(document.getElementById("root")).render(React.createElement(CreatorReleasePanel,{submissionId:' +
        JSON.stringify(f.item.id) +
        "}));",
      resolveDir: root,
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    define: { "process.env.NODE_ENV": '"production"' },
  });
}
const css = (
  await Promise.all(
    [
      "app/globals.css",
      "app/brand-studio/studio-portal.css",
      "app/manufacturers/[slug]/official-channel.css",
      "app/manufacturers/brand-channel-standard.css",
      "app/manufacturers/brand-channel-masthead.css",
      "app/creators/[slug]/creator-films.css",
    ].map((p) => readFile(resolve(root, p), "utf8")),
  )
).join("\n");
const html = (body) =>
  '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>' +
  css +
  "</style><body>" +
  body +
  "</body></html>";
const requests = [];
const server = createServer(async (req, res) => {
  try {
    const origin = "http://127.0.0.1:" + server.address().port,
      url = new URL(req.url, origin),
      path = url.pathname;
    if (path === "/fixture.js") {
      res.setHeader("content-type", "application/javascript");
      res.end(bundle.outputFiles[0].text);
      return;
    }
    if (path === "/edit") {
      res.setHeader("content-type", "text/html");
      res.end(
        html(
          '<main class="bsShell"><div class="bsMain"><div id="root"></div></div></main><script src="/fixture.js"></script>',
        ),
      );
      return;
    }
    if (
      ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(path)
    ) {
      res.setHeader("content-type", "font/ttf");
      res.end(await readFile(resolve(root, "public" + path)));
      return;
    }
    if (path.startsWith("/api/v1/creator-artwork/")) {
      res.setHeader("content-type", "image/svg+xml");
      res.end(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#151816"/><path d="M0 900 L600 250 L1000 600 L1400 100 L1600 900" fill="#303630"/></svg>',
      );
      return;
    }
    if (path.startsWith("/api/")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}),
      });
      const route = path.endsWith("/playback")
        ? playback
        : path.endsWith("/captions")
          ? captions
          : release;
      const response = await route[req.method](request, {
        params: Promise.resolve({ submissionId: f.item.id, itemId: "film" }),
      });
      requests.push({ path, method: req.method, status: response.status });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (path.startsWith("/watch/")) {
      const film = await publicData.getPublicCreatorFilm("film");
      res.statusCode = film ? 200 : 404;
      res.end(
        film
          ? html(renderToStaticMarkup(React.createElement("h1", null, film.title)))
          : "Not found",
      );
      return;
    }
    res.setHeader("content-type", "text/html");
    res.end(
      html(
        renderToStaticMarkup(
          await pageComponent.default({ params: Promise.resolve({ slug: f.channel.slug }) }),
        ),
      ),
    );
  } catch (error) {
    res.statusCode = error.status || 500;
    res.end(error.status === 404 ? "Not found" : String(error.message));
  }
});
await setup("provider_only");
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({
  ...(process.env.TNGO_CHROMIUM_PATH ? { executablePath: process.env.TNGO_CHROMIUM_PATH } : {}),
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }),
  errors = [];
page.setDefaultTimeout(7000);
page.on("pageerror", (error) => errors.push(error.message));
await page.route("**/*", (route) =>
  route.request().url().startsWith(base) ? route.continue() : route.abort(),
);
const checks = [];
async function scenario(name, fn) {
  try {
    await fn();
    checks.push({ name, passed: true });
  } catch (error) {
    checks.push({
      name,
      passed: false,
      error: error.message,
      body: (await page.locator("body").innerText()).slice(0, 2200),
    });
  }
}
async function publish() {
  await page.goto(base + "/edit");
  await page.getByLabel("Series (optional)").waitFor();
  await page.getByLabel("Series (optional)").fill("Range Journal");
  await page.getByRole("checkbox", { name: /I reviewed this exact approved revision/ }).check();
  await page.getByRole("button", { name: "Publish reviewed Creator film" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "The exact reviewed Creator film is published." })
    .waitFor();
}
async function unavailable() {
  const before = tokenRequests;
  assert.equal(
    (await page.request.get(base + "/api/v1/creator-films/film/playback")).status(),
    404,
  );
  assert.equal(
    (await page.request.get(base + "/api/v1/creator-films/film/captions")).status(),
    404,
  );
  assert.equal((await page.request.get(base + "/watch/films/film")).status(), 404);
  assert.equal(tokenRequests, before, "Revoked content cannot reach the token signer");
}
try {
  await scenario(
    "Provider-only private playback remains ready but public release is disabled and rejected server-side",
    async () => {
      assert.equal(f.item.readiness.playbackReady, true);
      await page.goto(base + "/edit");
      await page.getByText(/Retain and verify this exact original before publishing/).waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Publish reviewed Creator film" }).isDisabled(),
        true,
      );
      const state = await f.publication.getCreatorPublication(f.item.id);
      const response = await page.request.post(
        base + "/api/studio/creator-submissions/" + f.item.id + "/release",
        {
          headers: { origin: base },
          data: {
            action: "publish",
            expectedVersion: state.version,
            expectedSubmissionVersion: state.submissionVersion,
            expectedReleaseVersion: state.releaseVersion,
          },
        },
      );
      assert.equal(response.status(), 409);
      assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n, 0);
      await unavailable();
    },
  );
  await scenario(
    "Exact immutable original receipt allows explicit owner release and public series/player/captions",
    async () => {
      await setup("original");
      await publish();
      const record = f.raw
          .prepare("SELECT media_fingerprint FROM creator_media_publications")
          .get(),
        custody = JSON.parse(record.media_fingerprint).retainedOriginal;
      assert.equal(custody.kind, "immutable_original");
      assert.equal(
        custody.originalId,
        f.raw.prepare("SELECT original_id FROM media_original_receipts").get().original_id,
      );
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(base + "/creators/" + f.channel.slug);
        await page.getByRole("heading", { name: "Range Journal" }).waitFor();
        await page.getByRole("link", { name: "Reviewed film" }).waitFor();
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        assert.doesNotMatch(
          await page.locator("body").innerText(),
          /originalId|storageKey|objectEtag|owner@fixture/,
        );
        await page.screenshot({
          path: resolve(output, "creator-film-" + width + ".png"),
          fullPage: true,
        });
      }
      assert.equal(
        (await page.request.get(base + "/api/v1/creator-films/film/playback")).status(),
        200,
      );
      const track = await page.request.get(base + "/api/v1/creator-films/film/captions");
      assert.equal(track.status(), 200);
      assert.match(await track.text(), /^WEBVTT/);
    },
  );
  await scenario(
    "Stale owner withdrawal preserves published snapshot; refreshed withdrawal revokes before signing",
    async () => {
      await page.goto(base + "/edit");
      await page.getByRole("button", { name: "Withdraw Creator film" }).waitFor();
      await f.save(f.item, { title: "New private draft" });
      await page.getByRole("checkbox", { name: /Withdraw this film/ }).check();
      await page.getByRole("button", { name: "Withdraw Creator film" }).click();
      await page.getByRole("alert").waitFor();
      assert.equal((await publicData.getPublicCreatorFilm("film")).title, "Reviewed film");
      await page.getByRole("button", { name: "Refresh release status" }).click();
      await page.getByRole("status").filter({ hasText: "Current release loaded." }).waitFor();
      await page.getByRole("checkbox", { name: /Withdraw this film/ }).check();
      await page.getByRole("button", { name: "Withdraw Creator film" }).click();
      await page
        .getByRole("status")
        .filter({ hasText: "The Creator film is withdrawn." })
        .waitFor();
      await unavailable();
    },
  );
  await scenario(
    "Current rights revocation removes published film, playback and captions",
    async () => {
      await setup("original");
      await publish();
      f.raw.exec("UPDATE media_uploads SET public_release_confirmed=0 WHERE id='film_upload'");
      await unavailable();
      await page.goto(base + "/creators/" + f.channel.slug);
      assert.equal(await page.getByRole("link", { name: "Reviewed film", exact: true }).count(), 0);
    },
  );
  await scenario(
    "Current custody revocation removes playback/captions and still permits owner withdrawal",
    async () => {
      await setup("original");
      await publish();
      f.raw.exec(
        "UPDATE media_original_deliveries SET status='unconfirmed' WHERE id='fixture_delivery'",
      );
      await unavailable();
      await page.goto(base + "/edit");
      await page.getByText(/Retain and verify this exact original before publishing/).waitFor();
      await page.getByRole("checkbox", { name: /Withdraw this film/ }).check();
      await page.getByRole("button", { name: "Withdraw Creator film" }).click();
      await page
        .getByRole("status")
        .filter({ hasText: "The Creator film is withdrawn." })
        .waitFor();
      assert.equal(
        f.raw.prepare("SELECT status FROM creator_media_publications").get().status,
        "withdrawn",
      );
      await unavailable();
    },
  );
  await scenario(
    "Actual same-origin and active owner guards reject foreign-origin or revoked-owner publication",
    async () => {
      await setup("original");
      const state = await f.publication.getCreatorPublication(f.item.id);
      const path = base + "/api/studio/creator-submissions/" + f.item.id + "/release",
        data = {
          action: "publish",
          expectedVersion: state.version,
          expectedSubmissionVersion: state.submissionVersion,
          expectedReleaseVersion: state.releaseVersion,
        };
      assert.equal(
        (
          await page.request.post(path, {
            headers: { origin: "https://foreign.fixture.test" },
            data,
          })
        ).status(),
        403,
      );
      f.raw.exec("UPDATE organization_memberships SET status='revoked' WHERE id='fixture_owner'");
      assert.equal(
        (await page.request.post(path, { headers: { origin: base }, data })).status(),
        403,
      );
      assert.equal(f.raw.prepare("SELECT count(*) n FROM creator_media_publications").get().n, 0);
    },
  );
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
  for (const fn of cleanup) fn();
  const report = {
    provenance:
      "Preserved Creator browser harness updated for integrated immutable-original custody. Actual release component, Creator page components, APIs, owner/origin guard, publication/custody/read services and migrated SQLite. Auth identity ingress, neutral artwork and token signer are explicit fixtures; no live provider/video upload. Watch route probes the real public read eligibility; video decoding is not claimed.",
    checks,
    requests,
    pageErrors: errors,
    productionChanged: false,
  };
  await writeFile(resolve(output, "acceptance.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (checks.some((check) => !check.passed) || errors.length) process.exitCode = 1;
}
