import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFile } from "node:fs/promises";
import ts from "typescript";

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
// eslint-disable-next-line no-unused-vars
const Link = ({ prefetch, ...props }) => React.createElement("a", props);
const accessKit = () => load("app/access-kit/access-shell.tsx", { Link });
const signUpDeps = async (deps) => ({
  ...(await accessKit()),
  ...(await load("app/account/email-sign-up.ts")),
  Link,
  safeAccountReturnTo: (value) => value || "/account",
  useState: React.useState,
  ...deps,
});

test("sign up form: required contact consent precedes hosted Trigger credentials and verification", async () => {
  const { useEmailSignUp } = await load("app/account/email-sign-up.ts", {
    useState: React.useState,
    useRef: React.useRef,
    useSignUp: () => ({ isLoaded: true, signUp: {} }),
    useClerk: () => ({ setActive() {} }),
    useUser: () => ({ isSignedIn: false }),
  });
  const { SignUpFrame } = await load(
    "app/account/sign-up-frame.tsx",
    await signUpDeps({ useEmailSignUp, useUser: () => ({ isSignedIn: false }) }),
  );
  const html = renderToStaticMarkup(
    React.createElement(SignUpFrame, { returnTo: "/academy", enabled: true }),
  );
  for (const [name, type] of [
    ["firstName", null],
    ["lastName", null],
    ["email", "email"],
    ["phoneNumber", "tel"],
  ]) {
    const input = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0];
    assert.ok(input, name);
    assert.match(input, /required=""/, name);
    if (type) assert.match(input, new RegExp(`type="${type}"`), name);
  }
  assert.ok(
    html.indexOf('name="lastName"') < html.indexOf('name="email"'),
    "names come before email",
  );
  const consent = html.match(/<input[^>]*name="terms"[^>]*>/)?.[0];
  assert.match(consent, /type="checkbox"/);
  assert.match(consent, /required=""/);
  assert.doesNotMatch(consent, /checked/);
  assert.match(html, /<button class="ax-btn" type="submit" disabled=""/);
  assert.match(html, /href="\/legal\/terms"[^>]*>TNGO Terms of Use</);
  assert.match(html, /href="\/legal\/privacy"[^>]*>Privacy Policy</);
  assert.match(html, /<button class="ax-btn" type="submit"[^>]*>Continue to Trigger/);
  assert.match(html, /href="\/sign-in\?return_to=%2Facademy"/);
  assert.doesNotMatch(html, /id="clerk-captcha"|name="password"|name="confirm"/);
  assert.doesNotMatch(html, /Verification code/);
});

test("sign-up delegates password and code collection to Trigger without hydrating contact values", async () => {
  const { SignUpView } = await load("app/account/sign-up-frame.tsx", await signUpDeps({}));
  const html = renderToStaticMarkup(
    React.createElement(SignUpView, { returnTo: "/invite/accept", enabled: true, isLoaded: true }),
  );
  assert.match(html, /password and verification are handled by Trigger/);
  assert.doesNotMatch(html, /name="password"|name="code"|value="member@example/);
  assert.match(html, /Continue to Trigger/);
  assert.match(html, /href="\/sign-in\?return_to=%2Finvite%2Faccept"/);
});

test("sign in frame: the sign-in card holds the account provider sign-in; unavailable is stated", async () => {
  const { SignInFrame } = await load("app/account/sign-in-frame.tsx", {
    ...(await accessKit()),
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
  assert.match(off, /Account access is unavailable/);
});

test("sign up form never calls the account provider when account access is not configured", async () => {
  const boom = () => {
    throw new Error("no provider");
  };
  const { SignUpFrame } = await load(
    "app/account/sign-up-frame.tsx",
    await signUpDeps({ useEmailSignUp: boom, useUser: boom }),
  );
  const html = renderToStaticMarkup(
    React.createElement(SignUpFrame, { returnTo: "/academy", enabled: false }),
  );
  assert.match(html, /Account access is unavailable/);
  assert.match(html, /<button class="ax-btn" type="submit" disabled=""/);
});

test("join screen: the headline is retitled by each join step", async () => {
  const { JoinScreen } = await load("app/sign-up/join-screen.tsx", await accessKit());
  const join = renderToStaticMarkup(
    React.createElement(JoinScreen, { title: "Membership" }, React.createElement("p", {}, "step")),
  );
  assert.match(join, /<h1[^>]*>(?:<[^>]+>)*Membership</);
  assert.doesNotMatch(join, /<h1[^>]*>(?:<[^>]+>)*Join TNGO</);
});
