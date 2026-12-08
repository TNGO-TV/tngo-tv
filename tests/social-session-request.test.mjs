import { logError, logEvent } from "./support/log-stub.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import React from "react";
import ts from "typescript";

test("Social requests the private profile only after Clerk has a signed-in user", async () => {
  const file = "app/social/social-app.tsx";
  // The data hook, DataState and SocialLink live in social-data.tsx, which social-app imports.
  const sources = await Promise.all(
    [file, "app/social/social-data.tsx"].map((name) =>
      readFile(new URL("../" + name, import.meta.url), "utf8"),
    ),
  );
  const ast = ts.createSourceFile(file, sources.join("\n"), ts.ScriptTarget.Latest, true);
  const names = new Set([
    "SocialApp",
    "AuthenticatedSocialSession",
    "SocialScreen",
    "useSocialData",
    "DataState",
    "SocialLink",
    "SignedOut",
  ]);
  const body = ast.statements
    .filter((node) => ts.isFunctionDeclaration(node) && names.has(node.name?.text))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const js = ts.transpileModule(body, {
    fileName: file,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  for (const [enabled, loaded, id, requests] of [
    [false, false, null, 0],
    [true, false, null, 0],
    [true, true, null, 0],
    [true, true, "member", 1],
  ]) {
    const calls = [];
    const exports = {};
    const dependencies = {
      logError,
      logEvent,
      React,
      useCustomerSessionEnabled: () => enabled,
      useAuth: () => ({ isLoaded: loaded, userId: id }),
      useState: (initial) => [initial, () => {}],
      useEffect: (fn) => fn(),
      fetch: (url) => {
        calls.push(url);
        return new Promise(() => {});
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      SOCIAL_COMMUNITY_ENABLED: true,
      Link: "a",
      SocialChrome: ({ children }) => React.createElement("div", null, children),
      SocialStart: () => null,
      ProfileStep: () => null,
      SocialOnboarding: () => null,
      EmptyState: () => null,
      ICONS: {},
    };
    Function("exports", ...Object.keys(dependencies), js)(exports, ...Object.values(dependencies));
    let element = React.createElement(exports.SocialApp, { path: [] });
    while (typeof element.type === "function") element = element.type(element.props);
    assert.deepEqual(calls, requests ? ["/api/social/me"] : []);
    const children = React.Children.toArray(element.props.children);
    const main = children.find((child) => child.type === "main");
    const shown = React.Children.toArray(main.props.children);
    if (!enabled || (loaded && !id)) {
      // A visitor gets the sign-in invitation, never a request for the private profile.
      assert.ok(shown.some((child) => child.type?.name === "SignedOut"));
    } else {
      const state = shown.find((child) => child.type === exports.DataState);
      assert.equal(state.props.error, "");
    }
  }
});
