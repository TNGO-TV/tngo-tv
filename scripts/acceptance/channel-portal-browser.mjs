import { transpileFixture, fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import sharp from "sharp";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { channelPortalAcceptanceFixture } from "../../tests/helpers/channel-portal-acceptance-fixture.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url)),
  out = resolve(root, ".sites-runtime/full-channel-browser"),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/evidence/full-channel-browser",
  );
await mkdir(out, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import './app/globals.css';import './app/v11.css';import './app/broadcast.css';import './app/brand-typography.css';import './app/brand-studio/studio-tools.css';import Page from './app/brand-studio/studio-app';import frames from './app/figma-layouts/data/channel-studio.json';createRoot(document.getElementById('root')).render(<Page frames={frames}/>);`,
    resolveDir: root,
    sourcefile: "portal-fixture.tsx",
    loader: "tsx",
  },
  bundle: true,
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "native-link",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "tsx",
          resolveDir: root,
          contents: "import React from 'react';export default function Link(p){return <a {...p}/>}",
        }));
      },
    },
  ],
  conditions: ["style"],
  external: ["/studio/portal/*"],
  format: "esm",
  outdir: out,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
});
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import './app/globals.css';import './app/v11.css';import './app/broadcast.css';import './app/brand-typography.css';import './app/creators/[slug]/creator-films.css';import './app/manufacturers/[slug]/official-channel.css';import './app/manufacturers/brand-channel-standard.css';import './app/manufacturers/brand-channel-masthead.css';import './app/public-frame.css';import {BrandSocialLinks} from './app/manufacturers/brand-social-links';const target=document.querySelector('[data-social-root]');createRoot(target).render(<BrandSocialLinks {...JSON.parse(target.dataset.socialRoot)}/>);`,
    resolveDir: root,
    sourcefile: "public-social-fixture.tsx",
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  external: ["/studio/portal/*"],
  format: "esm",
  outfile: resolve(out, "public.js"),
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
});
async function jsx(file, bindings) {
  const source = await readFile(resolve(root, file), "utf8"),
    ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) => n.getFullText(ast))
      .join("\n"),
    key = "__portal_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...bindings };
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
const f = await channelPortalAcceptanceFixture(),
  notFound = () => {
    throw Object.assign(Error("Not found"), { status: 404 });
  };
const layout = await jsx("app/channel-studio/layout.tsx", { ...f.deps, notFound });
const legacyLayout = await jsx("app/brand-studio/layout.tsx", { ...f.deps, notFound });
// Actual public page functions and social component. Unrelated Creator film projection is an explicitly empty fixture.
const publicBindings = {
  ...f.deps,
  notFound,
  BrandSocialLinks: (props) =>
    React.createElement("div", { "data-social-root": JSON.stringify(props) }),
  CreatorFilms: () => null,
  getPublicCreatorFilms: async () => [],
};
const publicPages = {
  creators: await jsx("app/creators/[slug]/page.tsx", publicBindings),
  businesses: await jsx("app/businesses/[slug]/page.tsx", publicBindings),
};
for (const kind of ["creator", "business"]) await f.publishTemplate(kind);

const html =
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"></head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>';
const telemetry = [],
  failures = new Map(),
  holds = new Map();
function holdNext(path) {
  let entered, release;
  const reached = new Promise((r) => (entered = r)),
    gate = new Promise((r) => (release = r));
  setTimeout(release, 12000).unref();
  holds.set(path, { entered, gate });
  return { reached, release };
}
const server = createServer(async (req, res) => {
  try {
    const base = "http://127.0.0.1:" + server.address().port,
      url = new URL(req.url, base);
    let response;
    if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      response = failures.has(url.pathname)
        ? Response.json(
            { error: "FIXTURE_OUTAGE", message: "Synthetic temporary transport failure." },
            { status: 503 },
          )
        : await f.dispatch(
            new Request(url, {
              method: req.method,
              headers: req.headers,
              ...(body.length ? { body } : {}),
            }),
          );
      const hold = holds.get(url.pathname);
      if (hold) {
        holds.delete(url.pathname);
        hold.entered();
        await hold.gate;
      }
      telemetry.push({ path: url.pathname, method: req.method, status: response.status });
    } else if (["/stdin.js", "/stdin.css", "/public.js", "/public.css"].includes(url.pathname))
      response = new Response(await readFile(resolve(out, url.pathname.slice(1))), {
        headers: { "content-type": url.pathname.endsWith(".js") ? "text/javascript" : "text/css" },
      });
    else if (
      /^\/studio\/portal\/[A-Za-z0-9_.-]+\.(ttf|svg|png)$/.test(url.pathname) ||
      url.pathname === "/branding/tngo-white.png"
    ) {
      try {
        response = new Response(await readFile(resolve(root, "public" + url.pathname)), {
          headers: {
            "content-type": url.pathname.endsWith(".ttf")
              ? "font/ttf"
              : url.pathname.endsWith(".svg")
                ? "image/svg+xml"
                : "image/png",
          },
        });
      } catch {
        response = new Response(null, { status: 404 });
      }
    } else if (["/channel-studio", "/brand-studio"].includes(url.pathname)) {
      await (url.pathname === "/brand-studio" ? legacyLayout : layout).default({ children: null });
      response = new Response(html, { headers: { "content-type": "text/html" } });
    } else if (/^\/(creators|businesses)\/[^/]+$/.test(url.pathname)) {
      const [, kind, slug] = url.pathname.split("/");
      const markup = renderToStaticMarkup(
        await publicPages[kind].default({ params: Promise.resolve({ slug }) }),
      );
      response = new Response(
        html
          .replaceAll("/stdin.", "/public.")
          .replace('<div id="root"></div>', '<div id="root">' + markup + "</div>"),
        { headers: { "content-type": "text/html" } },
      );
    } else if (url.pathname === "/sign-in")
      response = new Response("<h1>Synthetic sign-in boundary</h1>", {
        headers: { "content-type": "text/html" },
      });
    else response = new Response(null, { status: 404 });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    res.writeHead(error.status || 500, error.location ? { location: error.location } : {});
    res.end(error.status === 404 ? "Not found" : "Fixture request failed");
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + server.address().port;
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright"),
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TNGO_CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
const results = [],
  errors = [];
for (const width of (process.env.TNGO_BROWSER_WIDTHS || "390,1440").split(",").map(Number)) {
  const page = await browser.newPage({ viewport: { width, height: 1000 } });
  page.setDefaultTimeout(6000);
  await page.clock.install();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  const scenario = async (name, fn) => {
    if (process.env.TNGO_SCENARIO_FILTER && !name.includes(process.env.TNGO_SCENARIO_FILTER))
      return;
    console.log("RUN", width, name);
    try {
      await fn();
      results.push({ width, name, passed: true });
    } catch (e) {
      results.push({
        width,
        name,
        passed: false,
        error: e.message,
        body: (await page.locator("body").innerText()).slice(0, 1600),
        overflow: await page.evaluate(() =>
          Array.from(document.querySelectorAll("body *"))
            .map((e) => ({
              tag: e.tagName,
              cls: e.className,
              width: e.getBoundingClientRect().width,
              right: e.getBoundingClientRect().right,
            }))
            .filter((e) => e.right > innerWidth + 1 || e.width > innerWidth)
            .slice(0, 30),
        ),
      });
      await page.screenshot({
        path: resolve(evidence, "failure-" + width + "-" + results.length + ".png"),
        fullPage: true,
      });
    } finally {
      failures.clear();
      await page.clock.resume();
    }
  };
  const open = async (slug = f.slug, area = "overview") => {
    await page.goto("about:blank");
    await page.goto(base + "/channel-studio?channel=" + slug + "#" + area);
    await page.getByRole("combobox", { name: "Your channel", exact: true }).waitFor();
    await page.waitForFunction(() => !document.querySelector("#channel-studio-channel")?.disabled);
  };
  const form = () => page.getByRole("textbox", { name: "Public label", exact: true });
  const urlField = () => page.getByRole("textbox", { name: "HTTPS profile URL", exact: true });
  const submit = () => page.getByRole("button", { name: "Submit for review", exact: true });
  const channelPath = "/api/brand-studio/channels/" + f.slug;
  await scenario(
    "Actual server layouts reject signed-out/member and preserve owner/editor/viewer scoping",
    async () => {
      for (const route of ["/channel-studio", "/brand-studio"]) {
        f.setIdentity("signed-out");
        await page.goto(base + route);
        assert.match(page.url(), /\/sign-in\?/);
        f.setIdentity("member");
        assert.equal((await page.goto(base + route)).status(), 404);
        for (const role of ["owner", "editor", "viewer"]) {
          f.setIdentity(role);
          await page.goto(base + route + "?channel=" + f.slug);
          await page.getByRole("combobox", { name: "Your channel", exact: true }).waitFor();
        }
      }
      f.setIdentity("editor");
      await page.goto(base + "/channel-studio?channel=foreign-unassigned");
      await page
        .getByRole("heading", { name: "Channel Studio is not available", exact: true })
        .waitFor();
      assert.equal(
        await page.getByRole("combobox", { name: "Your channel", exact: true }).count(),
        0,
      );
    },
  );
  await scenario(
    "Full shell edits save to real SQLite, preserve 503/409 drafts, and reload pending review",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "appearance");
      await form().fill("Synthetic profile " + width);
      await urlField().fill("https://example.test/channel-" + width);
      const path = channelPath + "/social-links";
      failures.set(path, true);
      await submit().click();
      await page
        .getByRole("alert")
        .filter({ hasText: "Synthetic temporary transport failure" })
        .waitFor();
      assert.equal(await form().inputValue(), "Synthetic profile " + width);
      failures.delete(path);
      await submit().click();
      await page.getByRole("status").filter({ hasText: "submitted" }).waitFor();
      assert.equal(
        f.raw
          .prepare("SELECT visibility FROM channel_social_links WHERE label=?")
          .get("Synthetic profile " + width).visibility,
        "pending_review",
      );
      await page.reload();
      await page.getByText("Synthetic profile " + width, { exact: true }).waitFor();
      await form().fill("Duplicate stays editable");
      await urlField().fill("https://example.test/channel-" + width);
      await submit().click();
      await page.getByRole("alert").filter({ hasText: "already registered" }).waitFor();
      assert.equal(await form().inputValue(), "Duplicate stays editable");
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({ path: resolve(evidence, "shell-" + width + ".png"), fullPage: true });
    },
  );
  await scenario(
    "Late channel response cannot replace the newly selected authorized channel",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "content");
      const held = holdNext(channelPath);
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await held.reached;
      await page
        .getByRole("combobox", { name: "Your channel", exact: true })
        .selectOption(f.slugs.creator);
      await page.waitForFunction(
        () => !document.querySelector("#channel-studio-channel")?.disabled,
      );
      const response = page.waitForResponse(
        (r) => r.url() === base + channelPath && r.status() === 200,
      );
      held.release();
      await response;
      assert.equal(
        await page.getByRole("combobox", { name: "Your channel", exact: true }).inputValue(),
        f.slugs.creator,
      );
      assert.equal(await page.getByText("private_01.mp4", { exact: true }).count(), 0);
    },
  );
  await scenario(
    "Persisted revoked mutation clears whole shell and protected draft controls",
    async () => {
      const actor = "revocable" + width;
      f.setIdentity(actor);
      await open(f.slugs.business, "appearance");
      await form().fill("Protected unpublished link");
      await urlField().fill("https://example.test/revoked-" + width);
      f.revoke(actor, f.channels.business);
      await submit().click();
      await page
        .getByRole("heading", { name: "Channel Studio is not available", exact: true })
        .waitFor();
      assert.equal(await form().count(), 0);
      assert.doesNotMatch(await page.locator("body").innerText(), /Protected unpublished link/);
      f.setIdentity("editor");
      await page.getByRole("button", { name: "Retry Channel Studio", exact: true }).click();
      await form().waitFor();
      assert.equal(await form().inputValue(), "");
    },
  );
  await scenario(
    "Late successful mutation cannot restore authority after account sign-out",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "appearance");
      await form().fill("Accepted before sign-out " + width);
      await urlField().fill("https://example.test/before-revocation-" + width);
      const path = channelPath,
        held = holdNext(path + "/social-links");
      await submit().click();
      await held.reached;
      f.setIdentity("signed-out");
      await page.locator(".bsNav").getByRole("button", { name: "Content", exact: true }).click();
      const denied = page.waitForResponse((r) => r.url() === base + path && r.status() === 401);
      await page.clock.fastForward(16000);
      await denied;
      const late = page.waitForResponse(
        (r) => r.url() === base + path + "/social-links" && r.status() === 201,
      );
      held.release();
      await late;
      await page
        .getByRole("heading", { name: "Channel Studio is not available", exact: true })
        .waitFor();
      assert.equal(await page.getByRole("status").count(), 0);
      assert.equal(
        await page.getByRole("combobox", { name: "Your channel", exact: true }).count(),
        0,
      );
      await page.clock.resume();
    },
  );
  await scenario(
    "Actual background poll clears revoked channel and rejects an older authorized response",
    async () => {
      const actor = "revocable" + width;
      f.setIdentity(actor);
      await open(f.slug, "content");
      await page.getByText("private_01.mp4", { exact: true }).waitFor();
      const held = holdNext(channelPath);
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await held.reached;
      f.revoke(actor, f.channels.brand);
      const forbidden = page.waitForResponse(
        (r) => r.url() === base + channelPath && r.status() === 403,
      );
      await page.clock.fastForward(16000);
      await forbidden;
      held.release();
      await page
        .getByRole("heading", { name: "Channel Studio is not available", exact: true })
        .waitFor();
      assert.equal(await page.getByText("private_01.mp4", { exact: true }).count(), 0);
      await page.clock.resume();
    },
  );
  await scenario(
    "Full-shell transient refresh preserves loaded private workspace and recovers",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "content");
      await page.getByText("private_01.mp4", { exact: true }).waitFor();
      failures.set(channelPath, true);
      await page.getByRole("button", { name: "Refresh status", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page
        .getByRole("alert")
        .filter({ hasText: "Synthetic temporary transport failure" })
        .waitFor();
      assert.equal(await page.getByText("private_01.mp4", { exact: true }).count(), 1);
      failures.delete(channelPath);
      const response = page.waitForResponse(
        (r) => r.url() === base + channelPath && r.status() === 200,
      );
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await response;
      await page.locator(".bsNav").getByRole("button", { name: "Appearance", exact: true }).focus();
      await page.keyboard.press("Enter");
      await form().waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
    },
  );
  await scenario(
    "Authoritative refreshed viewer role disables parent shell edit controls",
    async () => {
      f.setIdentity("editor");
      await open(f.slugs.creator, "content");
      f.setIdentity("viewer");
      await page.getByRole("button", { name: "Refresh status", exact: true }).click();
      await page.getByRole("button", { name: "Appearance", exact: true }).click();
      await form().waitFor();
      assert.equal(await form().isDisabled(), true);
    },
  );

  for (const kind of ["creator", "business"])
    await scenario(
      kind +
        " social editor submission, owner conflict/review, actual public page, keyboard and withdrawal",
      async () => {
        const label = "Synthetic " + kind + " social " + width,
          slug = f.slugs[kind],
          publicUrl = base + "/" + (kind === "creator" ? "creators" : "businesses") + "/" + slug;
        const readPublic = async () => {
          const pending = page.waitForResponse(
            (r) => r.url() === base + "/api/v1/channels/" + slug + "/social-links",
          );
          await page.goto("about:blank");
          await page.goto(publicUrl);
          assert.equal((await pending).status(), 200);
        };
        f.setIdentity("editor");
        await open(slug, "appearance");
        await form().fill(label);
        await urlField().fill("https://example.test/" + kind + "-" + width);
        await submit().focus();
        await page.keyboard.press("Enter");
        await page.getByRole("status").filter({ hasText: "submitted" }).waitFor();
        let link = f.raw.prepare("SELECT * FROM channel_social_links WHERE label=?").get(label);
        assert.equal(link.visibility, "pending_review");
        f.setIdentity("signed-out");
        await readPublic();
        assert.equal(
          await page
            .getByRole("link", { name: "Synthetic " + kind + " on " + label, exact: true })
            .count(),
          0,
        );
        f.setIdentity("owner");
        await open(slug, "appearance");
        const record = () =>
          page.locator(".bsRecord").filter({ has: page.getByText(label, { exact: true }) });
        // Another owner decision wins after this browser loaded its review revision.
        assert.equal(
          (
            await f.dispatch(
              f.request(
                "/api/brand-studio/channels/" + slug + "/social-links/" + link.id,
                "PATCH",
                { visibility: "hidden", version: 1 },
              ),
            )
          ).status,
          200,
        );
        await record().getByRole("button", { name: "Approve", exact: true }).click();
        await page.getByRole("alert").filter({ hasText: "changed" }).waitFor();
        assert.equal(
          f.raw.prepare("SELECT visibility FROM channel_social_links WHERE id=?").get(link.id)
            .visibility,
          "hidden",
        );
        await page.reload();
        await record().getByRole("button", { name: "Approve", exact: true }).focus();
        await page.keyboard.press("Enter");
        await page.getByRole("status").filter({ hasText: "approved profile link" }).waitFor();
        f.setIdentity("signed-out");
        await readPublic();
        const publicLink = page.getByRole("link", {
          name: "Synthetic " + kind + " on " + label,
          exact: true,
        });
        await publicLink.waitFor();
        assert.equal(
          await publicLink.getAttribute("href"),
          "https://example.test/" + kind + "-" + width,
        );
        assert.equal(await publicLink.getAttribute("rel"), "noopener noreferrer");
        await publicLink.focus();
        assert.equal(await publicLink.evaluate((e) => e === document.activeElement), true);
        const box = await publicLink.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
        await page.screenshot({
          path: resolve(evidence, "social-" + kind + "-" + width + ".png"),
          fullPage: true,
        });
        f.setIdentity("owner");
        await open(slug, "appearance");
        await record().getByRole("button", { name: "Hide", exact: true }).click();
        await page.getByRole("status").filter({ hasText: "hidden from public view" }).waitFor();
        f.setIdentity("signed-out");
        await readPublic();
        assert.equal(
          await page
            .getByRole("link", { name: "Synthetic " + kind + " on " + label, exact: true })
            .count(),
          0,
        );
      },
    );

  await scenario(
    "Artwork refresh preserves unsaved accessible descriptions and transient loaded state",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "appearance");
      const section = page.locator(".bsArtwork"),
        description = section
          .getByRole("textbox", { name: "Accessible description", exact: true })
          .first();
      await page.waitForFunction(
        () =>
          document.querySelector('.bsArtwork input[maxlength="240"]')?.value ===
          "Authentic logo_on_light",
      );
      await description.fill("Private artwork description " + width);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).click();
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll(".bsArtwork button")).find(
            (b) => b.textContent === "Refresh artwork",
          )?.disabled,
      );
      assert.equal(await description.inputValue(), "Private artwork description " + width);
      const count = await section.locator(".bsArtworkPreview img").count(),
        path = channelPath + "/artwork";
      failures.set(path, true);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).click();
      await section
        .getByRole("alert")
        .filter({ hasText: "Synthetic temporary transport failure" })
        .waitFor();
      assert.equal(await description.inputValue(), "Private artwork description " + width);
      assert.equal(await section.locator(".bsArtworkPreview img").count(), count);
      failures.delete(path);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll(".bsArtwork button")).find(
            (b) => b.textContent === "Refresh artwork",
          )?.disabled,
      );
      assert.equal(await description.inputValue(), "Private artwork description " + width);
    },
  );
  await scenario("Artwork late read cannot overwrite a newly selected channel", async () => {
    f.setIdentity("editor");
    await open(f.slug, "appearance");
    const held = holdNext(channelPath + "/artwork");
    await page
      .locator(".bsArtwork")
      .getByRole("button", { name: "Refresh artwork", exact: true })
      .click();
    await held.reached;
    await page
      .getByRole("combobox", { name: "Your channel", exact: true })
      .selectOption(f.slugs.business);
    await page.waitForFunction(
      () =>
        document.querySelector('.bsArtwork input[maxlength="240"]')?.value ===
        "Synthetic logo_on_light",
    );
    const late = page.waitForResponse((r) => r.url() === base + channelPath + "/artwork");
    held.release();
    await late;
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    assert.equal(
      await page
        .locator(".bsArtwork")
        .getByRole("textbox", { name: "Accessible description", exact: true })
        .first()
        .inputValue(),
      "Synthetic logo_on_light",
    );
  });
  await scenario(
    "Artwork actual revocation clears private child fields and full parent authority",
    async () => {
      f.setIdentity("revocable" + width);
      await open(f.slugs.creator, "appearance");
      const section = page.locator(".bsArtwork");
      const field = section
        .getByRole("textbox", { name: "Accessible description", exact: true })
        .first();
      await field.fill("Private revoked artwork " + width);
      f.revoke("revocable" + width, f.channels.creator);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).click();
      await page
        .getByRole("heading", { name: "Channel Studio is not available", exact: true })
        .waitFor();
      assert.equal(await field.count(), 0);
      assert.doesNotMatch(await page.locator("body").innerText(), /Private revoked artwork/);
      f.setIdentity("editor");
      await page.getByRole("button", { name: "Retry Channel Studio", exact: true }).click();
      await page.locator(".bsArtwork").waitFor();
    },
  );

  await scenario(
    "Artwork real PNG upload retains a newer description and validates local dimensions",
    async () => {
      f.setIdentity("editor");
      await open(f.slug, "appearance");
      const section = page.locator(".bsArtwork");
      const card = section
        .locator(".bsArtworkCard")
        .filter({
          has: page.getByRole("heading", { name: "Logo for dark surfaces", exact: true }),
        });
      const description = card.getByRole("textbox", {
        name: "Accessible description",
        exact: true,
      });
      await description.fill("Synthetic uploaded description " + width);
      const bytes = await sharp({
        create: {
          width: 1800,
          height: 600,
          channels: 4,
          background: { r: width === 390 ? 18 : 19, g: 24, b: 28, alpha: 0 },
        },
      })
        .png()
        .toBuffer();
      const path = channelPath + "/artwork",
        held = holdNext(path);
      await card
        .locator("input[type=file]")
        .setInputFiles({
          name: "synthetic-logo-" + width + ".png",
          mimeType: "image/png",
          buffer: bytes,
        });
      await held.reached;
      await description.fill("Newer unsaved artwork description " + width);
      const saved = page.waitForResponse(
        (r) => r.url() === base + path && r.request().method() === "POST",
      );
      held.release();
      assert.ok([200, 201].includes((await saved).status()));
      await section.getByRole("status").filter({ hasText: "archived privately" }).waitFor();
      assert.equal(await description.inputValue(), "Newer unsaved artwork description " + width);
      const record = f.raw
        .prepare(
          "SELECT a.alt_text,m.sha256,m.storage_key AS storageKey FROM channel_artwork_assets a JOIN media_assets m ON m.id=a.asset_id WHERE a.channel_id=? AND a.slot='logo_on_dark'",
        )
        .get(f.channels.brand);
      assert.equal(record.alt_text, "Synthetic uploaded description " + width);
      assert.equal(record.sha256, await f.deps.sha256Hex(bytes));
      assert.deepEqual(f.artworkObjects.get(record.storageKey).bytes, new Uint8Array(bytes));
      const writes = telemetry.filter((r) => r.path === path && r.method === "POST").length;
      const invalid = await sharp({
        create: { width: 1, height: 1, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .png()
        .toBuffer();
      await card
        .locator("input[type=file]")
        .setInputFiles({ name: "invalid-size.png", mimeType: "image/png", buffer: invalid });
      await section.getByRole("alert").filter({ hasText: "exactly 1800" }).waitFor();
      assert.equal(telemetry.filter((r) => r.path === path && r.method === "POST").length, writes);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).click();
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll(".bsArtwork button")).find(
            (b) => b.textContent === "Refresh artwork",
          )?.disabled,
      );
      assert.equal(await description.inputValue(), "Newer unsaved artwork description " + width);
    },
  );
  await scenario(
    "Artwork owner review survives post-save read outage without a false success and reloads current revision",
    async () => {
      f.setIdentity("owner");
      await open(f.slug, "appearance");
      const section = page.locator(".bsArtwork");
      const card = section
        .locator(".bsArtworkCard")
        .filter({
          has: page.getByRole("heading", { name: "Logo for dark surfaces", exact: true }),
        });
      const field = card.getByRole("textbox", { name: "Accessible description", exact: true });
      await field.fill("Unsaved owner description " + width);
      failures.set(channelPath + "/artwork", true);
      await card.getByRole("button", { name: "Approve exact artwork", exact: true }).click();
      await section
        .getByRole("alert")
        .filter({ hasText: "Synthetic temporary transport failure" })
        .waitFor();
      assert.equal(await section.getByRole("status").count(), 0);
      assert.equal(await field.inputValue(), "Unsaved owner description " + width);
      failures.delete(channelPath + "/artwork");
      // The UI still holds its pre-review revision while the actual server has committed approval.
      await card.getByRole("button", { name: "Approve exact artwork", exact: true }).click();
      await section.getByRole("alert").filter({ hasText: "changed" }).waitFor();
      assert.equal(await field.inputValue(), "Unsaved owner description " + width);
      await section.getByRole("button", { name: "Refresh artwork", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () =>
          !Array.from(document.querySelectorAll(".bsArtwork button")).find(
            (b) => b.textContent === "Refresh artwork",
          )?.disabled,
      );
      assert.equal(
        await card.getByRole("button", { name: "Approve exact artwork", exact: true }).isDisabled(),
        true,
      );
      assert.equal(await field.inputValue(), "Unsaved owner description " + width);
    },
  );
  await page.close();
}
await browser.close();
await new Promise((done) => server.close(done));
f.close();
const report = {
  provenance:
    "Actual complete Channel Studio page and actual channel/legacy server-layout functions, actual membership/session/channel/artwork/social handlers on migrated SQLite. Only identity/provider capability ingress synthetic. Native HTTP and native-anchor Next Link shim replace hosted Next/RSC runtime. Public Creator/Business page functions and reviewed social component are actual; unrelated Creator film projection is an empty synthetic fixture. Approved artwork metadata and verified identity ingress are synthetic. All external requests blocked; no provider or live mutations.",
  results,
  browserErrors: errors,
  telemetry,
};
await writeFile(resolve(evidence, "results.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (results.some((r) => !r.passed) || errors.length) process.exitCode = 1;
