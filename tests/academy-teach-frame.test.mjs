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
import { publicBrowsingPage } from "../lib/domain/public-browsing.ts";

const { TeachFrameView } = await load("app/academy/teach/teach-frame.tsx", {
  ...bind,
  data: await layout("academy--teach"),
  FigmaLayoutView,
  bindFooter: (await academyBindings()).bindFooter,
  useState: React.useState,
  useSignUp: () => ({}),
  useClerk: () => ({}),
  useUser: () => ({}),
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
  assert.match(html, /<input type="checkbox" form="tngo-teach-account" required="" name="terms"\/>/);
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
