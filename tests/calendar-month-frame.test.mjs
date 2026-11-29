import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FigmaLayoutView } from "./support/figma-layout-fixture.mjs";
import { load } from "./helpers/studios-fixture.mjs";

const layout = JSON.parse(
  await readFile(new URL("../app/figma-layouts/data/calendar.json", import.meta.url), "utf8"),
);
const helpers = await load("app/figma-layouts/bind.ts");
const { calendarBindings } = await load("app/news/news-exact-bindings.ts", helpers);

test("the selected calendar month owns the active label, underline and current-date link", () => {
  const next = new Date();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const month = next.toISOString().slice(0, 7);
  const bindings = calendarBindings(layout, [], month);
  for (const device of helpers.DEVICES) {
    const tree = helpers.frameTree(layout[device]);
    const strip = tree.descendants(tree.root).find((node) => node.name.startsWith("Month tabs"));
    const [first, second] = tree.children(strip);
    const bound = bindings[device];
    assert.equal(bound[second.id].href, `/calendar?month=${month}`);
    assert.equal(bound[second.id].currentDate, true);
    assert.equal(bound[first.id].currentDate, false);
    for (const layer of ["Label", "Underline"]) {
      const idle = tree.find(second, layer)[0],
        active = tree.find(first, layer)[0];
      assert.equal(bound[idle.id].variantStyle, active.style);
      assert.equal(bound[active.id].variantStyle, idle.style);
    }
  }
});

test("a deep link outside the rolling window keeps the requested month reachable", () => {
  const bound = calendarBindings(layout, [], "2001-12");
  for (const device of helpers.DEVICES) {
    const tabs = Object.values(bound[device]).filter((value) =>
      value.href?.startsWith("/calendar?month="),
    );
    assert.equal(tabs.filter((tab) => tab.currentDate).length, 1);
    assert.deepEqual(
      tabs.slice(0, 2).map((tab) => tab.href),
      ["/calendar?month=2001-12", "/calendar?month=2002-01"],
    );
  }
});

test("the calendar frame renders one dated link and one selected underline", () => {
  const month = "2001-12";
  const html = renderToStaticMarkup(
    React.createElement(FigmaLayoutView, {
      layouts: layout,
      bindings: calendarBindings(layout, [], month),
    }),
  );
  const link = html.match(/<a\b[^>]*aria-current="date"[^>]*>/g);
  assert.equal(link?.length, 1);
  assert.match(link[0], /href="\/calendar\?month=2001-12"/);
  assert.equal((html.match(/calendar-month-mark-half\.png/g) ?? []).length, 1);
});
