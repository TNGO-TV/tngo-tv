import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { transpileFixture } from "./support/fixture-logger.mjs";
import { photoPage } from "./support/photo-page.mjs";

test("Advertise page renders matte charcoal sponsorship overview linking to /enquire?intent=advertising", async () => {
  const source = await readFile(new URL("../app/advertise/page.tsx", import.meta.url), "utf8");
  const parsed = ts.createSourceFile(
    "app/advertise/page.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = parsed.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(parsed))
    .join("\n");
  const key = `__adv_test_${crypto.randomUUID().replaceAll("-", "")}`;
  const deps = {
    ...photoPage,
    React,
    AgeGateBoundary: () => null,
    SiteHeader: () => null,
    Link: ({ children, prefetch: _prefetch, ...props }) =>
      React.createElement("a", props, children),
  };
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  let mod;
  try {
    mod = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
  const html = renderToStaticMarkup(React.createElement(mod.default));
  assert.match(html, /href="\/enquire\?intent=advertising"/);
  assert.match(html, /href="\/brands"/);
  assert.match(html, /<h2>Sponsorship and advertising<\/h2>/);
  assert.doesNotMatch(html, /buy coverage|How advertising works here|Where the line is/);
  assert.doesNotMatch(
    html,
    /Honest Brand Receipts|brands\.tngo\.tv|academy\.tngo\.tv|MEDIA SPEC|test mode/i,
  );
});
