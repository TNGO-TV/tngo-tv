import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { creatorsPageDeps } from "./support/figma-layout-fixture.mjs";

test("every creator home frame displays its approved sign-up label on the working link", async () => {
  const { layouts, FigmaLayoutView, creatorHomeBindings } = await creatorsPageDeps();
  const path = "/creators/sign-up";
  const bindings = creatorHomeBindings(layouts, path, {});
  for (const device of ["phone", "desktop", "tv"]) {
    const html = renderToStaticMarkup(
      React.createElement(FigmaLayoutView, {
        layouts: { ...layouts, desktop: layouts[device] },
        bindings: { desktop: bindings[device] },
      }),
    );
    const links = Array.from(html.matchAll(/<a\b([^>]+)>([\s\S]*?)<\/a>/g));
    const actions = links.filter((link) => link[1].includes('href="' + path + '"'));
    assert.ok(actions.length > 0, device);
    for (const action of actions) assert.match(action[2], /Become a creator/);
  }
});
