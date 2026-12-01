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
          ...(kind === "channel" ? ["Invoices and payouts"] : ["Zin.Zan"]),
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

test("Zin.Zan: the approved tab (485:*) for channels with the switch on; gone and closed up otherwise", () => {
  const ids = { phone: "485:10784", desktop: "485:10880", tv: "485:10976" };
  const original = { phone: [315, 2251.375], desktop: [311, 2144], tv: [311, 2144] };
  for (const device of ["phone", "desktop", "tv"]) {
    assert.ok(frames.brand[device].nodes.some((node) => node.id === ids[device]));
    const off = render(frames.brand, tabs("overview")).layouts[device];
    assert.ok(!tabRow(off).some((item) => item.label === "Zin.Zan"));
    // Without the tab the layout is the approved tab-row copy (476:10311) again.
    assert.equal(node(off, "Your channel").box[1], original[device][0]);
    assert.equal(off.nodes[0].box[3], original[device][1]);
    const on = render(frames.brand, tabs("overview", null, true)).layouts[device];
    assert.ok(tabRow(on).some((item) => item.label === "Zin.Zan"));
  }
});

test("Zin.Zan tab: the frame's empty panel (485:10682 / 485:10791 / 485:10887)", () => {
  // [panel y, panel height, footer y, frame height] from the approved frames.
  const frame = {
    phone: [356, 379, 767, 911],
    desktop: [311, 379, 722, 790],
    tv: [311, 379, 722, 790],
  };
  const result = render(frames.brand, tabs("zinzan", null, true), { tool: { body: null } });
  for (const device of ["phone", "desktop", "tv"]) {
    const layout = result.layouts[device];
    const panel = node(layout, "Zin.Zan panel");
    assert.deepEqual(
      [panel.box[1], panel.box[3], node(layout, "Footer").box[1], layout.nodes[0].box[3]],
      frame[device],
      device,
    );
    const inside = layout.nodes.filter((item) => item.parent === panel.id);
    assert.deepEqual(
      inside.map((item) => item.name),
      ["Tool body"],
    );
    const active = tabRow(layout).find((item) => item.label === "Zin.Zan").tab;
    const overview = tabRow(render(frames.brand, tabs("overview", null, true)).layouts[device])[0]
      .tab;
    assert.equal(active.style, overview.style);
  }
});

test("Zin.Zan: one switch per channel, set by TNGO's owner; never called a Flare", async () => {
  const app = await read("app/brand-studio/studio-app.tsx");
  assert.match(app, /const zinzan = Boolean\(selectedAccess\?\.zinzanEnabled\);/);
  assert.match(app, /zinzan: null,/);
  assert.match(
    app,
    /session\.isOwner && selectedAccess && selectedChannelType === "manufacturer" && <ZinZanAccess/,
  );
  for (const file of [
    "app/brand-studio/zinzan-access.tsx",
    "app/api/brand-studio/channels/[slug]/zinzan/route.ts",
    "drizzle/0212_zinzan_access.sql",
  ])
    assert.doesNotMatch(await read(file), /flare/i, file);
});
