import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

async function panel(retainedOriginalReady) {
  const states = [];
  let cursor = 0,
    effect,
    mounted = false;
  const publication = {
    version: 0,
    status: "draft",
    seriesTitle: "",
    videoFormat: "film",
    submissionVersion: 3,
    releaseVersion: 1,
    submissionRevision: 2,
    title: "Approved film",
    synopsis: "Approved description",
    ready: retainedOriginalReady,
    retainedOriginalReady,
    profilePublished: true,
    watchPath: "/watch/films/fixture",
  };
  const deps = {
    React,
    useState(initial) {
      const i = cursor++;
      if (!(i in states)) states[i] = initial;
      return [
        states[i],
        (value) => {
          states[i] = value;
        },
      ];
    },
    useEffect(fn) {
      if (!mounted) effect = fn;
    },
    fetch: async () => Response.json({ publication }),
  };
  const raw = await readFile("app/brand-studio/creator-release-panel.tsx", "utf8");
  const ast = ts.createSourceFile(
    "panel.tsx",
    raw,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__custody_ui_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = deps;
  const js = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.React,
      },
    },
  ).outputText;
  const component = (
    await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"))
  ).CreatorReleasePanel;
  delete globalThis[key];
  const render = () => {
    cursor = 0;
    return component({ submissionId: "fixture" });
  };
  render();
  mounted = true;
  const cleanup = effect();
  await new Promise((done) => setImmediate(done));
  const tree = render();
  cleanup();
  return renderToStaticMarkup(tree);
}
test("missing retained original explains why an approved Creator film cannot publish", async () => {
  const html = await panel(false);
  assert.match(html, /Retain and verify this exact original before publishing/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Publish reviewed Creator film<\/button>/);
  assert.doesNotMatch(html, /storage_key|provider_asset|original_/);
});
test("a recorded retained original does not show a spurious custody blocker", async () => {
  const html = await panel(true);
  assert.doesNotMatch(html, /Retain and verify this exact original/);
});
