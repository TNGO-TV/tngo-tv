import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as figma from "./support/figma-layout-fixture.mjs";
import { publicWorker } from "./helpers/public-worker.mjs";

test("built Worker: a visitor at /account is sent to sign in and back to /account", async (t) => {
  const runtime = await publicWorker(t, {
    TNGO_CLERK_ENABLED: "true",
    CLERK_PUBLISHABLE_KEY: "pk_test_" + Buffer.from("clerk.tngo.tv$").toString("base64"),
    CLERK_SECRET_KEY: "sk_test_fixture",
  });
  // Any query is dropped: the visitor returns to the plain account page.
  for (const path of ["/account", "/account?billing_return_to=%2Faccount%2Finvoices&tag=a"]) {
    const response = await runtime.dispatchFetch("https://tngo.tv" + path, {
      headers: { accept: "text/html" },
      redirect: "manual",
    });
    assert.equal(response.status, 307, path);
    assert.equal(
      new URL(response.headers.get("location"), "https://tngo.tv").pathname +
        new URL(response.headers.get("location"), "https://tngo.tv").search,
      "/sign-in?return_to=%2Faccount",
      path,
    );
  }
});

test("the account frame shows the member's own name and email, never the frame's sample words", async () => {
  const { AccountFrame } = await figma.load("app/account/account-frame.tsx", {
    React,
    ...figma.bind,
    FigmaLayoutView: figma.FigmaLayoutView,
    layouts: await figma.layout("account"),
    useClerk: () => assert.fail("not configured"),
    useEffect: React.useEffect,
    useState: React.useState,
    billingAccountDestination: () => null,
  });
  const html = renderToStaticMarkup(
    React.createElement(AccountFrame, {
      enabled: false,
      member: { name: "Ada Fixture", email: "ada@example.test" },
    }),
  );
  assert.match(html, />Ada Fixture</);
  assert.match(html, />ada@example.test</);
  assert.doesNotMatch(html, />(Title|Label|Signed out)</);
  assert.doesNotMatch(html, /href="\/sign-in/);
  assert.match(html, /aria-label="Signed in"/);
  assert.match(html, />Signed in</);
  assert.doesNotMatch(html, />Sign in</);
  assert.match(html, /aria-label="Sign out"/);
});
