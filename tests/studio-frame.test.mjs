import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile, access } from "node:fs/promises";
import ts from "typescript";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const frames = {
  brand: { route: "/brand-studio" },
  channel: { route: "/channel-studio" },
};

async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__studio_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = { React, ...deps };
  const js = transpileFixture(
    `const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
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
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

const studio = await load("app/brand-studio/studio-frame.tsx");
const tabs = (area, invoices = null, zinzan = false) => ({
  area,
  select: () => undefined,
  invoices,
  zinzan,
});

test("StudioFrame renders the 256px sidebar with all workspace areas and marks active area", () => {
  const html = renderToStaticMarkup(
    React.createElement(studio.StudioFrame, {
      frames: frames.brand,
      tabs: tabs("team"),
      tool: { body: React.createElement("p", null, "Team panel") },
    }),
  );
  for (const label of [
    "Overview",
    "Content",
    "Submissions",
    "Appearance",
    "Distribution",
    "Team",
    "Analytics",
  ]) {
    assert.match(html, new RegExp(`>${label}<`));
  }
  assert.match(html, /aria-pressed="true" aria-current="page"[^>]*>Team<\/button>/);
  assert.match(html, /<h1 class="csHeaderTitle">Team<\/h1>/);
  assert.match(html, /Team panel/);
  assert.doesNotMatch(html, />Zin\.Zan</);
});

test("Zin.Zan tab appears only when enabled and Invoices links to settlements when available", () => {
  const withZinzan = renderToStaticMarkup(
    React.createElement(studio.StudioFrame, {
      frames: frames.brand,
      tabs: tabs("zinzan", null, true),
      tool: { body: null },
    }),
  );
  assert.match(withZinzan, /aria-pressed="true" aria-current="page"[^>]*>Zin\.Zan<\/button>/);

  const withInvoices = renderToStaticMarkup(
    React.createElement(studio.StudioFrame, {
      frames: frames.channel,
      tabs: tabs("overview", "/channel-studio/settlements"),
    }),
  );
  assert.match(withInvoices, /href="\/channel-studio\/settlements"[^>]*>Invoices and payouts<\/a>/);

  const withoutInvoices = renderToStaticMarkup(
    React.createElement(studio.StudioFrame, {
      frames: frames.channel,
      tabs: tabs("overview", null),
    }),
  );
  assert.match(
    withoutInvoices,
    /<button type="button" disabled=""[^>]*>Invoices and payouts<\/button>/,
  );
});

test("one Studio for every channel: the founding read-only overview is gone", async () => {
  await assert.rejects(
    access(new URL("../app/brand-studio/founding-overview.tsx", import.meta.url)),
  );
  const layout = await read("app/brand-studio/layout.tsx");
  assert.doesNotMatch(
    layout,
    /Founding|founding|launchManufacturerChannels|LegacyBrandStudioFrame/,
  );
  assert.doesNotMatch(await read("app/figma-page-frame.tsx"), /LegacyBrandStudioFrame/);
  const exact = await read("app/figma-layouts/exact-routes.ts");
  assert.match(exact, /"\/brand-studio"/);
  assert.match(exact, /"\/channel-studio"/);
  assert.match(
    await read("app/brand-studio/page.tsx"),
    /data\/brand-studio\.json[\s\S]*<StudioApp frames=/,
  );
  assert.match(
    await read("app/channel-studio/page.tsx"),
    /data\/channel-studio\.json[\s\S]*<StudioApp frames=/,
  );
});
