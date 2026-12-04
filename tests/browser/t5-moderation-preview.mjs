import { launchBrowser } from "../support/browser.mjs";
import { fixtureLoggerPlugin } from "../support/fixture-logger.mjs";
// Local component preview only. Owner authorization is tested through the HTTP handler separately.
import { build } from "esbuild";
import ts from "typescript";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const folder = "docs/testing/evidence/T5-B";
await mkdir(folder, { recursive: true });
const source = await readFile("app/social/social-app.tsx", "utf8"),
  ast = ts.createSourceFile("tools.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = new Set(["socialApi", "useSocialData", "DataState", "SocialLink"]);
const helper =
  "import {logError,logEvent} from '@/lib/server/log';import React,{useEffect,useState} from 'react';const SOCIAL_COMMUNITY_ENABLED=true;const Link=({children,...props})=><a {...props}>{children}</a>;\n" +
  ast.statements
    .filter((n) => ts.isFunctionDeclaration(n) && names.has(n.name?.text))
    .map((n) => n.getFullText(ast))
    .join("\n");
const result = await build({
  stdin: {
    contents:
      "import React from 'react';import {createRoot} from 'react-dom/client';import Moderation from './app/studio/social-moderation/page.tsx';createRoot(document.getElementById('root')).render(<div className='operationsStudio'><Moderation/></div>);",
    loader: "tsx",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: "esm",
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "social-tools-preview",
      setup(b) {
        b.onResolve({ filter: /social\/social-app$/ }, () => ({
          path: "social-tools",
          namespace: "preview",
        }));
        b.onLoad({ filter: /.*/, namespace: "preview" }, () => ({
          contents: helper,
          loader: "tsx",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
});
const css =
  (await readFile("app/globals.css", "utf8")).replace('@import "tailwindcss";', "") +
  (await readFile("app/studio/studio.css", "utf8")) +
  (await readFile("app/social/social.css", "utf8"));
let resolved = false,
  actions = [];
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://local").pathname;
  if (path === "/bundle.js") {
    res.setHeader("content-type", "text/javascript");
    res.end(result.outputFiles[0].text);
    return;
  }
  if (path === "/style.css") {
    res.setHeader("content-type", "text/css");
    res.end(css);
    return;
  }
  if (path.startsWith("/api/social/moderation")) {
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      actions.push(JSON.parse(body));
      resolved = true;
      res.end('{"ok":true}');
    } else
      res.end(
        JSON.stringify({
          reports: resolved
            ? []
            : [
                {
                  id: "report",
                  target_type: "flare",
                  target_id: "flare",
                  target_name: "",
                  reason: "Spam",
                  details: "",
                  created_at: "2026-10-27T00:00:00.000Z",
                },
              ],
        }),
      );
    return;
  }
  if (path.startsWith("/fonts/")) {
    try {
      res.end(await readFile(resolve("public", path.slice(1))));
    } catch {
      res.statusCode = 404;
      res.end();
    }
    return;
  }
  res.setHeader("content-type", "text/html");
  res.end(
    '<html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port,
  browser = await launchBrowser(chromium, { args: ["--no-sandbox"] });
try {
  for (const width of [390, 1440, 1920]) {
    resolved = false;
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(origin);
    await page.getByRole("button", { name: "Warn", exact: true }).waitFor();
    await page.screenshot({ path: `${folder}/moderation-${width}.png`, fullPage: true });
    page.on("dialog", (d) => d.accept("Review community rules"));
    await page.getByRole("button", { name: "Warn", exact: true }).click();
    await page.getByRole("button", { name: "Warn", exact: true }).waitFor({ state: "hidden" });
    assert.equal(actions.at(-1).action, "warn");
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  await writeFile(
    folder + "/preview-results.json",
    JSON.stringify(
      {
        boundary:
          "Component preview; real API owner access and persistence tested in social-moderation-night.test.mjs",
        widths: [390, 1440, 1920],
        warnActionPassed: true,
      },
      null,
      2,
    ),
  );
}
