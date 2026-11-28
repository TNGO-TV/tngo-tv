import { fixtureLoggerPlugin } from "../tests/support/fixture-logger.mjs";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { studiosFixture } from "../tests/helpers/studios-fixture.mjs";
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const evidence = process.env.TNGO_STUDIOS_EVIDENCE_DIR || "docs/testing/evidence/finish-studios";
const out = resolve(root, ".sites-runtime/studios-ui");
await mkdir(out, { recursive: true });
await build({
  entryPoints: [resolve(root, "tests/fixtures/studios/entry.tsx")],
  bundle: true,
  format: "esm",
  outdir: out,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "fixture-navigation",
      setup(b) {
        b.onResolve({ filter: /^next\/(link|navigation)$/ }, (args) => ({
          path: args.path,
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          contents:
            args.path === "next/link"
              ? `import React from 'react';export default function Link({children,...props}){return React.createElement('a',props,children)}`
              : `export const usePathname=()=>location.pathname;export const useRouter=()=>({push:u=>location.assign(u)});`,
          loader: "js",
          resolveDir: root,
        }));
      },
    },
  ],
});
const f = await studiosFixture();
const faults = new Map();
let artwork = [
  {
    id: "art_fixture",
    slot: "channel_hero",
    width: 1920,
    height: 640,
    status: "hidden",
    version: 1,
    altText: "Fixture artwork",
  },
];
const handler = async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    let response;
    if (url.pathname === "/__fixture") {
      let body = "";
      for await (const c of req) body += c;
      const input = JSON.parse(body || "{}");
      if (input.fail) faults.set(input.fail, input.status ?? 503);
      if (input.role) f.auth.role = input.role;
      if (input.bumpEnquiry) f.raw.exec("UPDATE brand_enquiries SET version=version+1");
      if (input.bumpHome) f.raw.exec("UPDATE homepage_documents SET version=version+1");
      response = Response.json({ ok: true });
    } else if (url.pathname.startsWith("/api/")) {
      const key = req.method + " " + url.pathname;
      if (faults.has(key)) {
        const status = faults.get(key);
        faults.delete(key);
        response = Response.json({ message: "Fixture request failed. Retry." }, { status });
      } else {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const bytes = Buffer.concat(chunks);
        const origin = "http://127.0.0.1:" + server.address().port;
        const request = new Request(origin + req.url, {
          method: req.method,
          headers: req.headers,
          ...(bytes.length ? { body: bytes } : {}),
        });
        const paths = {
          "/api/brand-studio/session": "session",
          "/api/studio/media-review": "review",
          "/api/studio/homepage": "home",
          "/api/studio/brand-enquiries": "enquiries",
          "/api/studio/partner-messages": "partners",
          "/api/studio/channel-workspaces": "workspaces",
        };
        let route = f.routes[paths[url.pathname]],
          params = {};
        if (url.pathname.startsWith("/api/studio/brand-enquiries/")) {
          route = f.routes.enquiry;
          params = { enquiryId: url.pathname.split("/").at(-1) };
        }
        if (url.pathname.startsWith("/api/studio/partner-messages/")) {
          route = f.routes.partner;
          params = { messageId: url.pathname.split("/").at(-1) };
        }
        if (url.pathname.startsWith("/api/studio/media-review/")) {
          route = f.routes.editorial;
          params = { mediaId: url.pathname.split("/").at(-1) };
        }
        if (url.pathname.endsWith("/media_missing/playback")) {
          route = f.routes.privatePlayback;
          params = { slug: "pof-usa", mediaId: "media_missing" };
        }
        if (/^\/api\/brand-studio\/channels\/[^/]+$/.test(url.pathname)) {
          route = f.routes.channel;
          params = { slug: url.pathname.split("/").at(-1) };
        }
        if (route && route[req.method]) {
          if (url.pathname === "/api/studio/homepage" && bytes.toString().includes('"publish"'))
            throw Error("Publication forbidden in this harness");
          response = await route[req.method](request, { params: Promise.resolve(params) });
        } else if (/^\/api\/studio\/media-uploads\/upload_ui_[ab]\/rights$/.test(url.pathname)) {
          const data = JSON.parse(bytes);
          response = Response.json({
            upload: {
              id: url.pathname.split("/").at(-2),
              declarationVersion: data.expectedVersion + 1,
            },
          });
        } else if (url.pathname.endsWith("/artwork"))
          response = Response.json({
            specs: [
              {
                slot: "channel_hero",
                title: "Channel hero",
                description: "Fixture canvas",
                width: 1920,
                height: 640,
                safeWidth: 1600,
                safeHeight: 500,
                required: true,
                mimeTypes: ["image/png"],
                formatLabel: "PNG",
                maxBytes: 8000000,
              },
            ],
            artwork,
          });
        else if (url.pathname.endsWith("/artwork/channel_hero") && req.method === "PATCH") {
          const data = JSON.parse(bytes);
          if (data.expectedVersion !== artwork[0].version)
            response = Response.json({ message: "Artwork changed. Reload." }, { status: 409 });
          else {
            artwork = [{ ...artwork[0], status: data.status, version: artwork[0].version + 1 }];
            response = Response.json({ artwork: artwork[0] });
          }
        } else if (url.pathname === "/api/studio/media-recovery")
          response = Response.json(
            req.method === "GET"
              ? {
                  jobs: { total: 1, processing: 1, stalled: 0, failed: 0, uncertainSubmissions: 0 },
                  recovery: { heartbeat: "recent" },
                  checks: [],
                }
              : { checked: 1, ready: 0, attention: 0 },
          );
        else
          response = Response.json({ message: "Fixture endpoint not configured" }, { status: 501 });
      }
    } else if (url.pathname === "/fixture.js" || url.pathname === "/fixture.css") {
      response = new Response(
        await readFile(resolve(out, url.pathname.endsWith(".js") ? "entry.js" : "entry.css")),
        {
          headers: {
            "content-type": url.pathname.endsWith(".js") ? "text/javascript" : "text/css",
          },
        },
      );
    } else if (/\.(png|jpg|webp|svg|mp4)$/.test(url.pathname))
      response = new Response(null, { status: 404 });
    else
      response = new Response(
        '<html><head><link rel="stylesheet" href="/fixture.css"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>',
        { headers: { "content-type": "text/html" } },
      );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    res.writeHead(500);
    res.end(String(e.message));
  }
};
const server = createServer(handler);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const results = [];
await page.route("**/*", (route) =>
  route.request().url().startsWith(base) ? route.continue() : route.abort(),
);
async function check(name, fn) {
  if (process.env.TNGO_STUDIOS_SCENARIO && !name.includes(process.env.TNGO_STUDIOS_SCENARIO))
    return;
  try {
    await fn();
    results.push({ name, passed: true });
  } catch (e) {
    results.push({ name, passed: false, error: e.message });
  }
}
const assert = (v, m) => {
  if (!v) throw Error(m);
};
try {
  await check(
    "Homepage confirmations reset when a different saved edition is reloaded",
    async () => {
      await page.goto(base + "/studio/homepage");
      await page.getByRole("button", { name: "Save draft", exact: true }).click();
      await page.getByText("Draft saved.", { exact: false }).waitFor();
      const rights = page.getByLabel(
        "I have checked sources, image rights and event viewing details.",
      );
      const approval = page.getByLabel(
        "I have reviewed this saved edition and approve publication.",
      );
      await rights.check();
      await approval.check();
      await page.getByText("Reload saved content", { exact: true }).click();
      await page.getByRole("button", { name: "Discard unsaved edits and reload" }).click();
      await page.waitForTimeout(150);
      assert(
        !(await rights.isChecked()) && !(await approval.isChecked()),
        "Reload retained prior publication confirmations",
      );
    },
  );
  await check("Enquiries can retry an initial load failure in place", async () => {
    await page.request.post(base + "/__fixture", {
      data: { fail: "GET /api/studio/brand-enquiries" },
    });
    await page.goto(base + "/studio/enquiries");
    await page.getByRole("alert").waitFor();
    await page.getByRole("button", { name: "Refresh enquiries" }).click({ timeout: 1500 });
    await page.getByRole("heading", { name: "Fixture product enquiry" }).waitFor();
  });
  await check("Partner draft survives a failed refresh without replaying creation", async () => {
    await page.goto(base + "/studio/partners");
    await page.getByLabel("Internal name", { exact: true }).fill("Private fixture placement");
    await page.getByLabel("Partner name", { exact: true }).fill("Fixture partner");
    await page.getByLabel("Headline", { exact: true }).fill("Private fixture headline");
    await page.request.post(base + "/__fixture", {
      data: { fail: "GET /api/studio/partner-messages" },
    });
    await page.getByRole("button", { name: "Create controlled message" }).click();
    await page
      .getByText("Your change was saved, but the list could not refresh.", { exact: false })
      .waitFor();
    await page.getByRole("button", { name: "Refresh messages" }).click();
    await page.getByRole("heading", { name: "Private fixture placement", exact: true }).waitFor();
    await page.getByLabel("Headline", { exact: true }).fill("Updated private fixture");
    await page.getByRole("button", { name: "Save audited change" }).click();
    await page.getByText("Version 2", { exact: true }).waitFor();
    assert(
      f.raw
        .prepare(
          "SELECT COUNT(*) AS n FROM partner_messages WHERE internal_name = 'Private fixture placement'",
        )
        .get().n === 1,
      "Draft creation replayed",
    );
    await page.reload();
    await page
      .locator("article")
      .filter({
        has: page.getByRole("heading", { name: "Private fixture placement", exact: true }),
      })
      .getByRole("button", { name: "Edit", exact: true })
      .click();
    assert(
      (await page.getByLabel("Headline", { exact: true }).inputValue()) ===
        "Updated private fixture",
      "Edited draft not persisted",
    );
  });
  await check("Enquiry conflict reloads the current revision before retry", async () => {
    await page.goto(base + "/studio/enquiries");
    await page.getByRole("heading", { name: "Fixture product enquiry" }).waitFor();
    await page.request.post(base + "/__fixture", { data: { bumpEnquiry: true } });
    await page.getByRole("button", { name: "Reviewed", exact: true }).click();
    await page
      .getByText("This enquiry changed. The latest status is loaded; review it before retrying.")
      .waitFor();
    await page.getByRole("button", { name: "Reviewed", exact: true }).click();
    await page.waitForTimeout(150);
    assert(
      f.raw
        .prepare("SELECT status FROM brand_enquiries WHERE subject='Fixture product enquiry'")
        .get().status === "reviewed",
      "Latest revision did not save",
    );
  });
  await check("Private player fails safely and restores keyboard focus on close", async () => {
    await page.goto(base + "/fixture/preview");
    const trigger = page.getByRole("button", {
      name: "Play Private fixture film privately in TNGO",
    });
    await trigger.click();
    await page.getByText("Playback unavailable", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Close private player" }).click();
    await page.waitForTimeout(100);
    assert(
      await trigger.evaluate((el) => el === document.activeElement),
      "Player did not restore focus",
    );
    await trigger.click();
    await page.getByText("Playback unavailable", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  });
  await check("Media review saves and reloads a private editorial draft", async () => {
    await page.goto(base + "/studio/media-review");
    await page.getByLabel("Public title", { exact: true }).fill("Private edited fixture");
    await page.getByRole("button", { name: "Save draft", exact: true }).click();
    await page.waitForTimeout(200);
    assert(
      f.raw
        .prepare(
          "SELECT curated_title FROM official_channel_media_editorial_versions WHERE media_id='media_ui_fixture' ORDER BY version DESC LIMIT 1",
        )
        .get().curated_title === "Private edited fixture",
      "Editorial draft did not persist",
    );
    await page.reload();
    await page.getByLabel("Public title", { exact: true }).waitFor();
    assert(
      (await page.getByLabel("Public title", { exact: true }).inputValue()) ===
        "Private edited fixture",
      "Draft reload differed",
    );
    assert(
      f.raw
        .prepare("SELECT release_status FROM official_channel_media WHERE id='media_ui_fixture'")
        .get().release_status === "draft_only",
      "Curation released media",
    );
  });
  await check(
    "Channel Studio switches persisted channel data and opens appearance in planning mode",
    async () => {
      await page.goto(base + "/channel-studio?channel=pof-usa");
      await page.getByLabel("Your channel", { exact: true }).waitFor();
      await page.getByRole("heading", { name: "POF USA", exact: true }).waitFor();
      await page.getByLabel("Your channel", { exact: true }).selectOption("hardy-rifles");
      await page.getByRole("heading", { name: "Hardy Rifles", exact: true }).waitFor();
      await page
        .getByRole("navigation", { name: "Channel Studio areas" })
        .getByRole("button", { name: "Appearance", exact: false })
        .click();
      await page.getByRole("heading", { name: "Artwork that fits everywhere." }).waitFor();
    },
  );
  await check(
    "Owner-only Studio pages display denied access without exposing records",
    async () => {
      await page.request.post(base + "/__fixture", { data: { role: "viewer" } });
      await page.goto(base + "/studio/enquiries");
      await page.getByRole("alert").waitFor();
      assert(
        (await page.getByRole("heading", { name: "Fixture product enquiry" }).count()) === 0,
        "Denied enquiry exposed",
      );
      await page.goto(base + "/studio/partners");
      await page.getByRole("alert").waitFor();
      assert(
        (await page
          .getByRole("heading", { name: "Private fixture placement", exact: true })
          .count()) === 0,
        "Denied partner exposed",
      );
      await page.request.post(base + "/__fixture", { data: { role: "owner" } });
    },
  );
  await check("Channel Studio retries an initial session failure", async () => {
    await page.request.post(base + "/__fixture", {
      data: { fail: "GET /api/brand-studio/session" },
    });
    await page.goto(base + "/channel-studio?channel=pof-usa");
    await page.getByRole("heading", { name: "Channel Studio is not available" }).waitFor();
    await page
      .getByRole("button", { name: "Retry Channel Studio", exact: true })
      .click({ timeout: 1200 });
    await page.getByRole("heading", { name: "POF USA", exact: true }).waitFor();
  });
  await check("Manual channel refresh reports failure and can retry", async () => {
    await page.goto(base + "/channel-studio?channel=pof-usa&scenario=refresh#content");
    await page.getByRole("button", { name: "Refresh status", exact: true }).waitFor();
    await page.request.post(base + "/__fixture", {
      data: { fail: "GET /api/brand-studio/channels/pof-usa" },
    });
    await page.getByRole("button", { name: "Refresh status", exact: true }).click();
    await page.getByRole("alert").waitFor({ timeout: 1200 });
    await page.getByRole("button", { name: "Refresh status", exact: true }).click();
    await page.waitForTimeout(100);
    assert((await page.getByRole("alert").count()) === 0, "Refresh did not recover");
  });
  await check(
    "An unauthorized requested channel never silently opens another channel",
    async () => {
      await page.goto(base + "/channel-studio?channel=outside-fixture");
      await page
        .getByRole("heading", { name: "Channel Studio is not available" })
        .waitFor({ timeout: 1200 });
      assert(
        (await page.getByLabel("Your channel", { exact: true }).count()) === 0,
        "Unknown channel silently replaced",
      );
    },
  );
  await check("Channel administrator is not told they can manage team membership", async () => {
    await page.request.post(base + "/__fixture", { data: { role: "brand_admin" } });
    await page.goto(base + "/channel-studio?channel=pof-usa#team");
    await page.getByText("Team membership", { exact: true }).waitFor({ timeout: 1200 });
    assert(
      (await page.getByText("Owner only", { exact: true }).count()) === 1,
      "Admin team authority was overstated",
    );
    await page.request.post(base + "/__fixture", { data: { role: "owner" } });
  });
  const fillAssent = async () => {
    await page
      .getByLabel("Full legal name of the represented party", { exact: true })
      .fill("Fixture Entity");
    await page.getByLabel("I am at least 18", { exact: false }).check();
    await page.getByLabel("I am the named individual", { exact: false }).check();
    await page.getByLabel("I agree to the exact Creator", { exact: false }).check();
  };
  await check(
    "Creator assent retains identical retry payload and accepts only a matching receipt",
    async () => {
      await page.goto(base + "/fixture/assent");
      await page.getByLabel("Fixture response").selectOption("fail_once");
      await fillAssent();
      await page.getByRole("button", { name: "Record agreement acceptance", exact: true }).click();
      await page.getByText("Acceptance could not be confirmed.", { exact: false }).waitFor();
      await page.getByRole("button", { name: "Record agreement acceptance", exact: true }).click();
      await page.getByText("Agreement acceptance recorded", { exact: false }).waitFor();
      const sent = JSON.parse(await page.getByTestId("assent-requests").textContent());
      assert(
        sent.length === 2 && JSON.stringify(sent[0]) === JSON.stringify(sent[1]),
        "Retry changed exact assent request",
      );
      assert(
        !("accountUserId" in sent[0]) && !("recordedAt" in sent[0]),
        "Client supplied actor/time",
      );
    },
  );
  await check(
    "Creator assent clears selections on same-version hash change and blocks unpublished documents",
    async () => {
      await page.goto(base + "/fixture/assent");
      await fillAssent();
      await page.getByRole("button", { name: "Change fixture document hash" }).click();
      assert(
        !(await page.getByLabel("I agree to the exact Creator", { exact: false }).isChecked()),
        "Changed bytes retained agreement",
      );
      await page.getByRole("button", { name: "Unpublish fixture bundle" }).click();
      await page
        .getByText("Creator agreement acceptance is not available yet.", { exact: false })
        .waitFor();
      assert(
        (await page.getByRole("button", { name: "Record agreement acceptance" }).count()) === 0,
        "Unpublished acceptance available",
      );
    },
  );
  await check("Creator assent rejects wrong-actor receipts and stale presentations", async () => {
    await page.goto(base + "/fixture/assent");
    await page.getByLabel("Fixture response").selectOption("invalid");
    await fillAssent();
    await page.getByRole("button", { name: "Record agreement acceptance" }).click();
    await page.getByText("Acceptance could not be confirmed.", { exact: false }).waitFor();
    await page.getByLabel("Fixture response").selectOption("conflict");
    await page.getByRole("button", { name: "Record agreement acceptance" }).click();
    await page.getByText("Your session or agreement changed.", { exact: false }).waitFor();
    assert(
      !(await page.getByLabel("I agree to the exact Creator", { exact: false }).isChecked()),
      "409 retained affirmative selection",
    );
  });
  await check("Late creator receipt cannot confirm a replacement account", async () => {
    await page.goto(base + "/fixture/assent");
    await page.getByLabel("Fixture response").selectOption("hold");
    await fillAssent();
    await page.getByRole("button", { name: "Record agreement acceptance" }).click();
    await page.getByRole("button", { name: "Change fixture account" }).click();
    await page.getByRole("button", { name: "Resolve fixture request" }).click();
    await page.waitForTimeout(80);
    assert(
      (await page.getByText("Agreement acceptance recorded", { exact: false }).count()) === 0,
      "Prior actor response leaked into new account",
    );
    assert(
      !(await page.getByLabel("I agree to the exact Creator", { exact: false }).isChecked()),
      "Account switch retained assent",
    );
  });
  await check(
    "Asset rights requires fresh review on revision/replacement and cannot replay a saved revision after refresh failure",
    async () => {
      await page.goto(base + "/fixture/rights");
      await page.getByText("Review rights", { exact: true }).click();
      const confirmation = page.getByLabel("I have reviewed these permissions", { exact: false });
      await confirmation.check();
      await page.getByRole("button", { name: "Advance fixture asset revision" }).click();
      await page.getByText("Review rights", { exact: true }).click();
      assert(!(await confirmation.isChecked()), "New revision retained review");
      assert(
        (await page.getByLabel("Rights owner", { exact: true }).inputValue()) ===
          "Updated fixture owner",
        "Editor retained stale rights owner",
      );
      await confirmation.check();
      await page.getByRole("button", { name: "Replace fixture asset" }).click();
      await page.getByText("Review rights", { exact: true }).click();
      assert(!(await confirmation.isChecked()), "Replacement asset retained review");
      await confirmation.check();
      await page.getByRole("button", { name: "Save immutable rights revision" }).click();
      await page
        .getByText("Rights saved, but the film could not refresh.", { exact: false })
        .waitFor();
      assert(
        await page.getByRole("button", { name: "Save immutable rights revision" }).isDisabled(),
        "Committed asset revision could be replayed",
      );
    },
  );
  await check("Artwork readiness excludes hidden artwork", async () => {
    await page.goto(base + "/fixture/artwork");
    await page.getByRole("heading", { name: "Artwork that fits everywhere." }).waitFor();
    await page.waitForTimeout(100);
    assert(
      (await page.getByText("0/1 required ready", { exact: true }).count()) === 1,
      "Hidden artwork counted as ready",
    );
  });
  await check("Processing retries a load failure and handles a busy recovery pass", async () => {
    await page.request.post(base + "/__fixture", {
      data: { fail: "GET /api/studio/media-recovery" },
    });
    await page.goto(base + "/studio/processing");
    await page.getByRole("alert").waitFor();
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("region", { name: "Processing totals" }).waitFor();
    await page.request.post(base + "/__fixture", {
      data: { fail: "POST /api/studio/media-recovery", status: 409 },
    });
    await page.getByRole("button", { name: "Check waiting videos" }).click();
    await page.getByText("A recovery pass is already running.").waitFor();
  });
} finally {
  await browser.close();
  server.close();
  f.close();
  await mkdir(resolve(root, evidence), { recursive: true });
  await writeFile(
    resolve(root, evidence, "ui.json"),
    JSON.stringify(
      {
        provenance:
          "Actual local client components; homepage/enquiry/partner/editorial/private-playback handlers use migrated SQLite; navigation/auth and artwork/recovery transport are fixtures; all external delivery blocked",
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(JSON.stringify(results, null, 2));
  if (results.some((r) => !r.passed)) process.exitCode = 1;
}
