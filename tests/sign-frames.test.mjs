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
  const key = `__sign_${crypto.randomUUID().replaceAll("-", "")}`;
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
const base = async (slug) => ({
  ...figma.bind,
  FigmaLayoutView: figma.FigmaLayoutView,
  layouts: await figma.layout(slug),
  bindFooter: () => {},
});

test("sign up frame: first and last name, email, password, confirm, terms with links, Create account and Sign in", async () => {
  const { useEmailSignUp } = await load("app/account/email-sign-up.ts", {
    useState: React.useState,
    useSignUp: () => ({ isLoaded: true, signUp: {} }),
    useClerk: () => ({ setActive() {} }),
    useUser: () => ({ isSignedIn: false }),
  });
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", {
    ...(await base("sign-up")),
    useEmailSignUp,
    useUser: () => ({ isSignedIn: false }),
    safeAccountReturnTo: (value) => value || "/account",
  });
  const html = renderToStaticMarkup(
    React.createElement(SignUpFrame, { returnTo: "/academy", enabled: true }),
  );
  for (const [name, type] of [
    ["firstName", "text"],
    ["lastName", "text"],
    ["email", "email"],
    ["password", "password"],
    ["confirm", "password"],
  ])
    assert.match(html, new RegExp(`form="tngo-sign-up" type="${type}"[^>]*name="${name}"`), name);
  for (const name of ["firstName", "lastName"])
    assert.match(
      html,
      new RegExp(`name="${name}"[^>]*required=""|required=""[^>]*name="${name}"`),
      name,
    );
  assert.ok(
    html.indexOf('name="lastName"') < html.indexOf('name="email"'),
    "names come before email",
  );
  assert.match(html, /type="checkbox"[^>]*form="tngo-sign-up"[^>]*required=""[^>]*name="terms"/);
  assert.match(html, /href="\/legal\/terms"[^>]*>Terms</);
  assert.match(html, /href="\/legal\/privacy"[^>]*>Privacy Policy</);
  assert.match(html, /<button type="submit" form="tngo-sign-up"[^>]*aria-label="Create account"/);
  assert.match(html, /href="\/sign-in\?return_to=%2Facademy"/);
  assert.match(html, /id="clerk-captcha"/);
});

test("sign in frame: the sign-in card holds the account provider sign-in; unavailable is stated", async () => {
  const { SignInFrame } = await load("app/account/sign-in-frame.tsx", {
    ...(await base("sign-in")),
    AccountPanel: ({ mode, returnTo }) =>
      React.createElement("div", { "data-panel": mode, "data-return": returnTo }),
  });
  const html = renderToStaticMarkup(
    React.createElement(SignInFrame, { returnTo: "/academy", enabled: true }),
  );
  assert.match(html, /data-panel="sign-in" data-return="\/academy"/);
  assert.match(html, />Sign in</);
  const off = renderToStaticMarkup(
    React.createElement(SignInFrame, { returnTo: "/academy", enabled: false }),
  );
  assert.match(off, /Account access is unavailable\./);
});

test("sign up frame never calls the account provider when account access is not configured", async () => {
  const boom = () => {
    throw new Error("no provider");
  };
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", {
    ...(await base("sign-up")),
    useEmailSignUp: boom,
    useUser: boom,
    safeAccountReturnTo: (value) => value || "/account",
  });
  const html = renderToStaticMarkup(
    React.createElement(SignUpFrame, { returnTo: "/academy", enabled: false }),
  );
  assert.match(html, /Account access is unavailable\./);
  assert.match(html, /<button type="submit" form="tngo-sign-up"[^>]*disabled/);
});

test("sign up and join frames: the headline is the frame's Join TNGO, retitled by each join step", async () => {
  const { SignUpFrame } = await load("app/account/sign-up-frame.tsx", {
    ...(await base("sign-up")),
    useEmailSignUp: () => ({}),
    useUser: () => ({}),
    safeAccountReturnTo: (value) => value || "/account",
  });
  const signUp = renderToStaticMarkup(
    React.createElement(SignUpFrame, { returnTo: "/account", enabled: false }),
  );
  assert.match(signUp, /<h1[^>]*>(?:<[^>]+>)*Join TNGO</);
  assert.doesNotMatch(signUp, />Sign up</);
  const { JoinFrame } = await load("app/sign-up/join-frame.tsx", {
    ...(await base("sign-up")),
  });
  const join = renderToStaticMarkup(
    React.createElement(JoinFrame, { title: "Membership" }, React.createElement("p", {}, "step")),
  );
  assert.match(join, /<h1[^>]*>(?:<[^>]+>)*Membership</);
  assert.doesNotMatch(join, /<h1[^>]*>(?:<[^>]+>)*Join TNGO</);
});
