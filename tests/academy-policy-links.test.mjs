import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("academy instructor consent links resolve to the canonical policy routes", async () => {
  const { outputFiles } = await build({
    entryPoints: ["app/academy/teach/teach-sign-up-form.tsx"],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    packages: "external",
  });
  const mod = { exports: {} };
  const load = new Function("module", "exports", "require", outputFiles[0].text);
  load(mod, mod.exports, createRequire(import.meta.url));
  const { TeachSignUpForm } = mod.exports;
  const html = renderToStaticMarkup(createElement(TeachSignUpForm));
  assert.match(html, /<a href="\/legal\/terms"[^>]*>Terms of Use<\/a>/);
  assert.match(html, /<a href="\/legal\/privacy"[^>]*>Privacy Policy<\/a>/);
});
