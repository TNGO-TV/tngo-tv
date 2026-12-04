import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { readFile, access } from "node:fs/promises";
import ts from "typescript";

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const frames = {
  brand: JSON.parse(await read("app/figma-layouts/data/brand-studio.json")),
  channel: JSON.parse(await read("app/figma-layouts/data/channel-studio.json")),
};

async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__studio_${crypto.randomUUID().replaceAll("-", "")}`;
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

const bind = await load("app/figma-layouts/bind.ts");
const studio = await load("app/brand-studio/studio-frame.tsx", {
  ...bind,
  offeredLayouts: JSON.parse(await read("app/figma-layouts/data/brand-studio-zinzan-offered.json")),
  selectedLayouts: JSON.parse(
    await read("app/figma-layouts/data/brand-studio-zinzan-selected.json"),
  ),
  useMemo: (fn) => fn(),
  FigmaLayoutView: () => null,
});
const render = (layouts, tabs, extra = {}) =>
  studio.StudioFrame({ frames: layouts, tabs, ...extra }).props;
const tabs = (area, invoices = null, zinzan = false) => ({
  area,
  select: () => undefined,
  invoices,
  zinzan,
});
const node = (layout, name) => layout.nodes.find((item) => item.name === name);
const tabRow = (layout) => {
  const row = node(layout, "Studio tabs");
  return layout.nodes
    .filter((item) => item.parent === row.id)
    .map((tab) => {
      const label = layout.nodes.find((item) => item.parent === tab.id && item.name === "Label");
      return { tab, label: label.text };
    });
};

test("both Studio frames carry the approval copy's tab row under the title", () => {
  for (const [kind, data] of Object.entries(frames))
    for (const device of ["phone", "desktop", "tv"]) {
      const layout = data[device];
      const labels = tabRow(layout).map((item) => item.label);
      assert.deepEqual(
        labels,
        [
          "Overview",
          "Content",
          "Submissions",
          "Appearance",
          "Distribution",
          "Team",
          "Analytics",
          ...(kind === "channel" ? ["Invoices and payouts"] : []),
        ],
        `${kind} ${device}`,
      );
      const title = layout.nodes.find((item) => item.text === "Channel Studio");
      const row = node(layout, "Studio tabs");
      const panel = node(layout, "Your channel");
      assert.equal(row.box[1], title.box[1] + title.box[3] + 32);
      assert.equal(panel.box[1], row.box[1] + row.box[3] + 32);
    }
});

test("the overview draws the frame; the selected tab takes the frame's Active tab style", () => {
  const overview = render(frames.brand, tabs("overview")).layouts.desktop;
  const [first, second] = tabRow(overview);
  assert.equal(first.tab.component, "60:22");
  const team = render(frames.brand, tabs("team"), { tool: { body: "x" } }).layouts.desktop;
  const row = tabRow(team);
  const style = (label) => row.find((item) => item.label === label).tab.style;
  assert.equal(style("Team"), first.tab.style);
  assert.equal(style("Overview"), second.tab.style);
  assert.ok(node(overview, "Channel library"), "overview keeps every panel");
});

test("a tool replaces the panels with one frame panel and moves the footer up", () => {
  for (const device of ["phone", "desktop", "tv"]) {
    const result = render(frames.brand, tabs("content"), { tool: { body: "tool" } });
    const layout = result.layouts[device];
    for (const gone of ["Channel library", "Public identity", "Submission review", "Data table"])
      assert.equal(node(layout, gone), undefined, `${device} ${gone}`);
    const panel = node(layout, "Your channel");
    const body = node(layout, "Tool body");
    const footer = node(layout, "Footer");
    assert.equal(body.parent, panel.id);
    assert.equal(panel.box[1] + panel.box[3] + 32, footer.box[1]);
    const bindings = result.bindings[device];
    assert.equal(bindings[body.id].grow, true);
    const heading = layout.nodes.find((item) => item.parent === panel.id && item.text !== null);
    assert.equal(bindings[heading.id].text, "Content");
    const original = frames.brand[device];
    const shift = footer.box[1] - node(original, "Footer").box[1];
    assert.equal(layout.nodes[0].box[3], original.nodes[0].box[3] + shift);
    const bar = layout.nodes.find((item) => item.name.startsWith("Bottom bar"));
    if (bar)
      assert.equal(
        bar.box[1],
        original.nodes.find((item) => item.name.startsWith("Bottom bar")).box[1] + shift,
      );
  }
});

test("Invoices and payouts links to settlements only where the channel has them", () => {
  const find = (result) => {
    const layout = result.layouts.desktop;
    const tab = tabRow(layout).find((item) => item.label === "Invoices and payouts").tab;
    return result.bindings.desktop[tab.id];
  };
  assert.equal(
    find(render(frames.channel, tabs("overview", "/channel-studio/settlements"))).href,
    "/channel-studio/settlements",
  );
  const off = find(render(frames.channel, tabs("overview")));
  assert.equal(off.disabled, true);
  assert.equal(off.href, undefined);
});

test("one Studio for every channel: the founding read-only overview is gone", async () => {
  await assert.rejects(
    access(new URL("../app/brand-studio/founding-overview.tsx", import.meta.url)),
  );
  const layout = await read("app/brand-studio/layout.tsx");
  assert.doesNotMatch(
    layout,
    /Founding|founding|launchManufacturerChannels|LegacyBrandStudioFrame/,
  );
  assert.doesNotMatch(await read("app/figma-page-frame.tsx"), /LegacyBrandStudioFrame/);
  const exact = await read("app/figma-layouts/exact-routes.ts");
  assert.match(exact, /"\/brand-studio"/);
  assert.match(exact, /"\/channel-studio"/);
  assert.match(
    await read("app/brand-studio/page.tsx"),
    /data\/brand-studio\.json[\s\S]*<StudioApp frames=/,
  );
  assert.match(
    await read("app/channel-studio/page.tsx"),
    /data\/channel-studio\.json[\s\S]*<StudioApp frames=/,
  );
});

test("Brand Studio selects complete approved exports for eligibility and the selected tab", () => {
  const ids = [
    ["phone", "476:10312", "529:13421", "485:10682"],
    ["desktop", "476:10414", "529:13491", "485:10791"],
    ["tv", "476:10503", "529:13583", "485:10887"],
  ];
  for (const [device, off, on, active] of ids) {
    const disabled = render(frames.brand, tabs("overview")).layouts[device];
    const enabled = render(frames.brand, tabs("overview", null, true)).layouts[device];
    const selected = render(frames.brand, tabs("zinzan", null, true), { tool: { body: null } })
      .layouts[device];
    assert.deepEqual([disabled.id, enabled.id, selected.id], [off, on, active]);
    assert.equal(
      tabRow(disabled).some((item) => item.label === "Zin.Zan"),
      false,
    );
    assert.equal(tabRow(enabled).at(-1).label, "Zin.Zan");
    const panel = node(selected, "Zin.Zan panel");
    assert.ok(panel);
    assert.equal(selected.nodes.filter((item) => item.parent === panel.id).length, 0);
    assert.equal(
      tabRow(render(frames.channel, tabs("overview", null, true)).layouts[device]).some(
        (item) => item.label === "Zin.Zan",
      ),
      false,
    );
  }
});

test("Zin.Zan: one switch per channel, set by TNGO's owner; never called a Flare", async () => {
  const app = await read("app/brand-studio/studio-app.tsx");
  assert.match(
    app,
    /const zinzan = frames\.route === "\/brand-studio" && Boolean\(selectedAccess\?\.zinzanEnabled\);/,
  );
  assert.match(app, /zinzan: null,/);
  assert.match(
    app,
    /session\.isOwner && selectedAccess && selectedChannelType === "manufacturer" && \(\s*<ZinZanAccess/,
  );
  for (const file of [
    "app/brand-studio/zinzan-access.tsx",
    "app/api/brand-studio/channels/[slug]/zinzan/route.ts",
    "drizzle/0214_zinzan_access.sql",
  ])
    assert.doesNotMatch(await read(file), /flare/i, file);
});
