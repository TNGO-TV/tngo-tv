import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { bind, layout, FigmaLayoutView, academyBindings } from "./support/figma-layout-fixture.mjs";

test("instructor entry keeps the public application reachable with and without account access", async () => {
  const filename = "app/academy/teach/teach-frame.tsx";
  const source = await readFile(new URL("../" + filename, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  let signedIn = false;
  const modules = {
    "react/jsx-runtime": jsx,
    "next/link": { default: "a" },
    "@clerk/react": {
      SignUp: ({ forceRedirectUrl, signInForceRedirectUrl }) => {
        assert.equal(forceRedirectUrl, "/academy/teach?application=1");
        assert.equal(signInForceRedirectUrl, forceRedirectUrl);
        return React.createElement("div", { "data-account-provider": "true" });
      },
      useUser: () => ({ isLoaded: true, isSignedIn: signedIn }),
    },
    "../../figma-layouts/bind": bind,
    "../../figma-layouts/figma-layout-view": { FigmaLayoutView },
    "../../figma-layouts/data/academy--teach.json": { default: await layout("academy--teach") },
    "../academy-exact-bindings": await academyBindings(),
    "./teach-frame.css": {},
  };
  const module = { exports: {} };
  new Function("require", "exports", outputText)((specifier) => {
    assert.ok(Object.hasOwn(modules, specifier), specifier);
    return modules[specifier];
  }, module.exports);
  const render = (accountsEnabled) =>
    renderToStaticMarkup(React.createElement(module.exports.TeachFrame, { accountsEnabled }));
  assert.match(render(false), /href="\/academy\/teach\?application=1"/);
  assert.doesNotMatch(render(false), /data-account-provider/);
  assert.match(render(true), /data-account-provider="true"/);
  signedIn = true;
  const member = render(true);
  assert.match(member, /href="\/academy\/teach\?application=1"[^>]*>Continue/);
  assert.doesNotMatch(member, /data-account-provider/);
});
