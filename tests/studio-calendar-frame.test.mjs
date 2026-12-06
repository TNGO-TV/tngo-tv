import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { bind, layout, load } from "./support/figma-layout-fixture.mjs";
const layouts = await layout("studio--calendar");

test("Studio calendar renders the event list and the event form's own publication actions at each width", async () => {
  for (const device of bind.DEVICES) {
    const { default: Calendar } = await load("app/studio/calendar/page.tsx", {
      ...bind,
      layouts,
      useState: React.useState,
      useEffect: React.useEffect,
      useViewport: () => ({ device }),
      Link: "a",
      footerRoutes: {},
    });
    const html = renderToStaticMarkup(React.createElement(Calendar));
    assert.equal((html.match(/Event  \/  Date  \/  Status  \/  Location/g) ?? []).length, 3);
    assert.doesNotMatch(html, /· value/);
    assert.match(
      html,
      /<button(?=[^>]*name="published")(?=[^>]*value="false")[^>]*><span[^>]*>Save draft</,
    );
    assert.match(
      html,
      /<button(?=[^>]*name="published")(?=[^>]*value="true")[^>]*><span[^>]*>Publish</,
    );
    assert.match(html, />Add event</);
  }
});
