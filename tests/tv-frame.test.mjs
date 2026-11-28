import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import * as figma from "./support/figma-layout-fixture.mjs";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__tv_${crypto.randomUUID().replaceAll("-", "")}`;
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

test("/tv draws its approved frame: pairing status under Connect your television, film tiles and the 16:9 slot", async () => {
  const { default: Television } = await load("app/tv/page.tsx", {
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("tv"),
    bindFooter: () => {},
    QRCode: {},
    useEffect: () => {},
    useRef: React.useRef,
    useState: React.useState,
  });
  const html = renderToStaticMarkup(React.createElement(Television));
  assert.match(html, /Scan\. Approve\. Watch\./);
  assert.match(html, /role="status"[^>]*>Creating a private television credential…</);
  assert.doesNotMatch(
    html,
    /QR code · secure device activation/,
    "the frame note is replaced by the live pairing status",
  );
  assert.match(html, /<button[^>]*aria-label="Connect television"[^>]*disabled/);
  assert.match(
    html,
    /Film 16:9 · 1920×1080/,
    "the Now playing slot keeps its placeholder until a film plays",
  );
  assert.doesNotMatch(html, /[Tt]est\b/);
});
