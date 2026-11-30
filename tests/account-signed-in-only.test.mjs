import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as figma from "./support/figma-layout-fixture.mjs";

test("a visitor at /account is sent to sign in and back, query kept", async () => {
  const asked = [];
  const { default: AccountPage } = await figma.load("app/account/page.tsx", {
    React,
    requireCustomerUser: async (returnTo) => {
      asked.push(returnTo);
      throw Object.assign(new Error("redirect"), { returnTo });
    },
    AccountScreen: () => assert.fail("a visitor never sees the account frame"),
  });
  await assert.rejects(AccountPage({ searchParams: Promise.resolve({}) }), /redirect/);
  await assert.rejects(
    AccountPage({ searchParams: Promise.resolve({ billing: "portal", tag: ["a", "b"] }) }),
    /redirect/,
  );
  assert.deepEqual(asked, ["/account", "/account?billing=portal&tag=a&tag=b"]);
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
  assert.match(html, /aria-label="Sign out"/);
});
