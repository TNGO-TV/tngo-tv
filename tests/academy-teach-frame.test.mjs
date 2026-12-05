import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  bind,
  layout,
  load,
  FigmaLayoutView,
  academyBindings,
} from "./support/figma-layout-fixture.mjs";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";
import { load as loadModule } from "./helpers/studios-fixture.mjs";
const { publicBrowsingPage } = await loadModule("lib/domain/public-browsing.ts");

const { TeachFrameView } = await load("app/academy/teach/teach-frame.tsx", {
  ...bind,
  useEmailSignUp: () => {
    throw new Error("the view never calls the account provider");
  },
  data: await layout("academy--teach"),
  FigmaLayoutView,
  bindFooter: (await academyBindings()).bindFooter,
  useCustomerSessionEnabled: () => true,
  APPLICATION_PATH: "/academy/teach?application=1",
});
const render = (props) => renderToStaticMarkup(React.createElement(TeachFrameView, props));

test("the instructor account form is the frame's own Name, Email and Password fields", () => {
  const html = render({ live: true, isLoaded: true });
  assert.match(html, /Teach on TNGO\./);
  for (const [name, type] of [
    ["name", "text"],
    ["email", "email"],
    ["password", "password"],
  ])
    assert.ok(
      (html.match(/<input[^>]*>/g) ?? []).some(
        (tag) =>
          tag.includes('form="tngo-teach-account"') &&
          tag.includes(`name="${name}"`) &&
          tag.includes(`type="${type}"`),
      ),
      name,
    );
  assert.match(html, /type="submit" form="tngo-teach-account"[^>]*aria-label="Continue"/);
  assert.match(html, /href="\/sign-in\?return_to=%2Facademy%2Fteach%3Fapplication%3D1"/);
  assert.doesNotMatch(html, /data-account-provider/);
});

test("after Continue the email field takes the code and the terms must be agreed", () => {
  const html = render({ live: true, isLoaded: true, verify: true });
  assert.match(html, /name="code"/);
  assert.match(html, /autoComplete="one-time-code"|autocomplete="one-time-code"/);
  assert.match(
    html,
    /<input type="checkbox" form="tngo-teach-account" required="" name="terms"\/>/,
  );
  assert.match(html, /href="\/legal\/terms"/);
  assert.doesNotMatch(html, /name="password"/);
  assert.match(html, /Verify email/);
});

test("without account access the form is shown but cannot be sent", () => {
  const html = render({});
  assert.match(html, /Account access is unavailable\./);
  assert.match(html, /type="submit"[^>]*disabled/);
});

test("the Teach page loads the account provider, as the other sign-up pages do", () => {
  assert.equal(publicBrowsingPage("/academy/teach"), false);
  assert.equal(publicBrowsingPage("/academy"), true);
  assert.equal(publicBrowsingPage("/academy/teach/onboarding/account"), true);
});

test("with the paywall on, a visitor joins first and arrives signed in at the application", async () => {
  // The page stays a members' route: visitors go through /sign-up (sign up, pay, verify).
  for (const enforced of [false, true]) {
    const { routeAccess } = await loadD1Module("lib/domain/access.ts", {
      PAYWALL_ENFORCED: enforced,
    });
    assert.equal(routeAccess("/academy/teach"), "member_unverified");
  }
  const { enforceRouteAccess } = await loadModule("worker/access-gate.ts", {
    getCustomerContext: () => null,
    getAccess: async () => assert.fail("a visitor has no access record"),
  });
  const refused = await enforceRouteAccess(
    new Request("https://tngo.tv/academy/teach"),
    "member_unverified",
  );
  assert.equal(refused.status, 307);
  assert.equal(
    refused.headers.get("location"),
    "https://tngo.tv/sign-up?return_to=%2Facademy%2Fteach",
  );
  // Back at /academy/teach signed in, the member is sent on to the application;
  // the account form is never shown to them.
  const { default: TeachPage } = await loadModule("app/academy/teach/page.tsx", {
    React,
    getCustomerUser: async () => ({ id: "user_fixture" }),
    TeachFrame: () => assert.fail("the account form must not render for a member"),
    TeachSignUpForm: () => React.createElement("form", { "aria-label": "Instructor application" }),
    Media: () => null,
    RoutePageFrame: ({ children }) => children,
    APPLICATION_PATH: "/academy/teach?application=1",
  });
  for (const query of [{}, { application: "1" }]) {
    const page = await TeachPage({ searchParams: Promise.resolve(query) });
    assert.match(renderToStaticMarkup(page), /aria-label="Instructor application"/);
  }
});
