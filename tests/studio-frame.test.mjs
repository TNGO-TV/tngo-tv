import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile, access } from "node:fs/promises";
import ts from "typescript";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");

async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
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

const Link = ({ prefetch: _prefetch, ...props }) => React.createElement("a", props);
const studio = await load("app/brand-studio/studio-frame.tsx", { Link });
const tabs = (area, invoices = null, zinzan = false) => ({
  area,
  select: () => undefined,
  invoices,
  zinzan,
});
const html = (props) => renderToStaticMarkup(React.createElement(studio.StudioFrame, props));
const tabLabels = (markup) =>
  [...markup.matchAll(/class="tv-chip"[^>]*>([^<]+)</g)].map((match) => match[1]);

test("both Studios share one title and tab row, with the selected tab pressed", () => {
  for (const kind of ["brand", "channel"]) {
    const markup = html({ kind, tabs: tabs("content"), overview: "Overview body" });
    assert.match(markup, /<h1 class="tv-h1">Channel Studio<\/h1>/);
    assert.match(markup, /<nav class="studioTabs" aria-label="Studio areas">/);
    assert.match(markup, /aria-pressed="true">Content</);
    assert.equal(markup.match(/aria-pressed="true"/g).length, 1);
    assert.deepEqual(tabLabels(markup).slice(0, 7), [
      "Overview",
      "Content",
      "Submissions",
      "Appearance",
      "Distribution",
      "Team",
      "Analytics",
    ]);
    assert.match(markup, /Overview body/);
    assert.doesNotMatch(markup, /data-figma|Label|Title</);
  }
});

test("a tool replaces the overview with one panel titled with its area", () => {
  const markup = html({
    kind: "channel",
    tabs: tabs("team"),
    overview: "Overview body",
    tool: { body: "Team body" },
  });
  assert.doesNotMatch(markup, /Overview body/);
  assert.match(markup, /<section class="tv-panel studioPanel" aria-labelledby="studio-tool">/);
  assert.match(markup, /<h2 id="studio-tool">Team<\/h2><div class="studioTool">Team body<\/div>/);
  assert.match(
    html({ kind: "brand", tabs: tabs("team"), tool: { heading: "Members", body: "x" } }),
    /<h2 id="studio-tool">Members<\/h2>/,
  );
});

test("Invoices and payouts links to settlements only where the channel has them", () => {
  const linked = html({ kind: "channel", tabs: tabs("overview", "/channel-studio/settlements") });
  assert.match(
    linked,
    /<a class="tv-chip" href="\/channel-studio\/settlements">Invoices and payouts<\/a>/,
  );
  const off = html({ kind: "channel", tabs: tabs("overview") });
  assert.match(
    off,
    /<button type="button" class="tv-chip" disabled="">Invoices and payouts<\/button>/,
  );
  assert.doesNotMatch(
    html({ kind: "brand", tabs: tabs("overview", "/channel-studio/settlements") }),
    /Invoices and payouts/,
  );
});

test("Zin.Zan shows only for brand channels TNGO has switched it on for", () => {
  assert.equal(
    tabLabels(html({ kind: "brand", tabs: tabs("overview") })).includes("Zin.Zan"),
    false,
  );
  assert.equal(
    tabLabels(html({ kind: "brand", tabs: tabs("overview", null, true) })).at(-1),
    "Zin.Zan",
  );
  assert.equal(
    tabLabels(html({ kind: "channel", tabs: tabs("overview", null, true) })).includes("Zin.Zan"),
    false,
  );
});

test("one Studio for every channel, with no Figma frame data", async () => {
  await assert.rejects(
    access(new URL("../app/brand-studio/founding-overview.tsx", import.meta.url)),
  );
  const layout = await read("app/brand-studio/layout.tsx");
  assert.doesNotMatch(
    layout,
    /Founding|founding|launchManufacturerChannels|LegacyBrandStudioFrame/,
  );
  assert.match(await read("app/brand-studio/page.tsx"), /<StudioApp kind="brand" \/>/);
  assert.match(await read("app/channel-studio/page.tsx"), /<StudioApp kind="channel" \/>/);
  for (const file of [
    "app/brand-studio/page.tsx",
    "app/channel-studio/page.tsx",
    "app/brand-studio/studio-frame.tsx",
    "app/brand-studio/studio-app.tsx",
  ])
    assert.doesNotMatch(await read(file), /figma/i, file);
});

test("Zin.Zan: one switch per channel, set by TNGO's owner; never called a Flare", async () => {
  const app = await read("app/brand-studio/studio-app.tsx");
  assert.match(
    app,
    /const zinzan = kind === "brand" && Boolean\(selectedAccess\?\.zinzanEnabled\);/,
  );
  assert.match(
    app,
    /session\.isOwner && selectedAccess && selectedChannelType === "manufacturer" && \(\s*<ZinZanAccess/,
  );
  for (const file of [
    "app/brand-studio/zinzan-access.tsx",
    "app/api/brand-studio/channels/[slug]/zinzan/route.ts",
    "drizzle/0214_zinzan_access.sql",
  ])
    assert.doesNotMatch(await read(file), /flare/i, file);
});
