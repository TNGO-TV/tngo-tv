import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "./support/figma-layout-fixture.mjs";

test("Studio calendar renders an empty event list and the form's own publication actions", async () => {
  const { default: Calendar } = await load("app/studio/calendar/page.tsx", {
    useState: React.useState,
    useEffect: React.useEffect,
  });
  const html = renderToStaticMarkup(React.createElement(Calendar));
  assert.match(html, /No events yet\./);
  assert.doesNotMatch(html, /· value|figma/);
  assert.match(html, /<button(?=[^>]*name="published")(?=[^>]*value="false")[^>]*>Save draft</);
  assert.match(html, /<button(?=[^>]*name="published")(?=[^>]*value="true")[^>]*>Publish</);
  assert.match(html, />Add event</);
});
