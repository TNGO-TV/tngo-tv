"use client";
import { type ReactNode, useMemo } from "react";
import {
  FigmaLayoutView,
  type DeviceBindings,
  type FrameLayout,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices, DEVICES, frameTree } from "../figma-layouts/bind";
import "./studio-tools.css";

/** The Studio areas, in the order of the frame's tab row (approved 30 Nov: Figma section
 * 476:10311, and the Zin.Zan tab in 485:10682 / 485:10791 / 485:10887). "Invoices and
 * payouts" is a link, not an area. Zin.Zan shows only for channels TNGO has switched it on
 * for (channels.zinzan_enabled); its panel is filled by the Zin.Zan build, not by the shell. */
export const studioAreas = [
  ["overview", "Overview"],
  ["content", "Content"],
  ["submissions", "Submissions"],
  ["appearance", "Appearance"],
  ["distribution", "Distribution"],
  ["team", "Team"],
  ["analytics", "Analytics"],
  ["zinzan", "Zin.Zan"],
] as const;
export type StudioArea = (typeof studioAreas)[number][0];
export const isStudioArea = (value: string): value is StudioArea =>
  studioAreas.some(([id]) => id === value);
const areaForLabel = new Map<string, StudioArea>(studioAreas.map(([id, label]) => [label, id]));
const labelForArea = new Map<StudioArea, string>(studioAreas.map(([id, label]) => [id, label]));

const TOOL_BODY = "Tool body";
const ZINZAN = "Zin.Zan";

/** Takes the Zin.Zan tab out of the row for a channel without it. When the tab sat alone on
 * its own line (the phone frame wraps the row), the row and everything below close up. */
function withoutZinZan(layout: FrameLayout): FrameLayout {
  const tree = frameTree(layout);
  const row = tree.section("Studio tabs");
  const tab = row && tree.children(row).find((item) => tree.textIn(item)?.text === ZINZAN);
  if (!row || !tab) return layout;
  const gone = new Set([tab, ...tree.descendants(tab)].map((node) => node.id));
  const rest = tree.children(row).filter((item) => item !== tab);
  const bottom = Math.max(...rest.map((item) => item.box![1] + item.box![3]));
  const shift = bottom - (row.box![1] + row.box![3]);
  const cut = row.box![1] + row.box![3];
  const content = tree.byId.get(row.parent!)!;
  return {
    ...layout,
    nodes: layout.nodes
      .filter((node) => !gone.has(node.id))
      .map((node) => {
        if (!node.box || !shift) return node;
        const box = [...node.box];
        if (node === row || node === content || node === tree.root) box[3] += shift;
        else if (box[1] >= cut) box[1] += shift;
        return { ...node, box };
      }),
  };
}

/** Draws the selected tab in the frame's Active tab style and every other tab in its Default
 * style (the Tab component's two variants, both drawn by the frame). */
function selectTab(layout: FrameLayout, label: string): FrameLayout {
  const tree = frameTree(layout);
  const row = tree.section("Studio tabs");
  if (!row) return layout;
  const tabs = tree.children(row);
  const styleOf = (tab: LayoutNode) => {
    const [text, underline] = tree.children(tab);
    return { tab: tab.style, text: text.style, underline: underline.style };
  };
  const active = tabs.find((tab) => tab.component === "60:22");
  const inactive = tabs.find((tab) => tab.component !== "60:22");
  if (!active || !inactive) return layout;
  const styles = { active: styleOf(active), inactive: styleOf(inactive) };
  const restyle = new Map<string, number>();
  for (const tab of tabs) {
    const [text, underline] = tree.children(tab);
    const look = text.text === label ? styles.active : styles.inactive;
    restyle.set(tab.id, look.tab).set(text.id, look.text).set(underline.id, look.underline);
  }
  return {
    ...layout,
    nodes: layout.nodes.map((node) =>
      restyle.has(node.id) ? { ...node, style: restyle.get(node.id)! } : node,
    ),
  };
}

/** A Studio tool drawn in the frame: the header, title, tab row, footer and phone bar stay as
 * the frame draws them; the panels are replaced by one panel in the frame's panel style (its
 * first panel, "Your channel"), titled with the tool's name, whose body holds the tool. */
function toolLayout(layout: FrameLayout, area: StudioArea): FrameLayout {
  const tree = frameTree(layout);
  const tabs = tree.section("Studio tabs")!;
  const content = tree.byId.get(tabs.parent!)!;
  const panels = tree.children(content).filter((node) => node.box![1] > tabs.box![1]);
  const footer = panels.find((node) => node.name === "Footer")!;
  const [panel] = panels;
  const heading = tree.children(panel)[0];
  const gap = panel.box![1] - (tabs.box![1] + tabs.box![3]);
  const inset = heading.box![1] - panel.box![1];
  const bodyTop = heading.box![1] + heading.box![3] + inset;
  // The Zin.Zan frame draws its panel empty, at the first panel's size, with no heading: the
  // Zin.Zan build fills the whole panel.
  const zinzan = area === "zinzan";
  const bodyHeight = zinzan ? panel.box![3] - (bodyTop - panel.box![1]) - inset : 46;
  const panelHeight = bodyTop + bodyHeight + inset - panel.box![1];
  const shift = panel.box![1] + panelHeight + gap - footer.box![1];
  const removed = new Set(
    panels
      .filter((node) => node !== footer)
      .flatMap((node) => [node, ...tree.descendants(node)])
      .filter((node) => node !== panel && node !== heading)
      .map((node) => node.id),
  );
  const below = new Set(
    [footer, ...tree.descendants(footer)]
      .concat(
        tree
          .children(tree.root)
          .filter((node) => node.box![1] >= content.box![1] + content.box![3]),
      )
      .flatMap((node) => [node, ...tree.descendants(node)])
      .map((node) => node.id),
  );
  const nodes: LayoutNode[] = [];
  for (const node of layout.nodes) {
    if (removed.has(node.id) || (zinzan && node === heading)) continue;
    const box = node.box && [...node.box];
    if (box && below.has(node.id)) box[1] += shift;
    if (box && (node === tree.root || node === content)) box[3] += shift;
    if (box && node === panel) box[3] = panelHeight;
    nodes.push(
      zinzan && node === panel ? { ...node, box, name: "Zin.Zan panel" } : { ...node, box },
    );
    if (zinzan ? node === panel : node === heading)
      nodes.push({
        id: `${panel.id}:tool`,
        parent: panel.id,
        visible: true,
        box: zinzan
          ? [
              heading.box![0],
              heading.box![1],
              heading.box![2],
              bodyHeight + (bodyTop - heading.box![1]),
            ]
          : [heading.box![0], bodyTop, heading.box![2], bodyHeight],
        style: tree.find(tree.root, "Actions").map((actions) => actions.style)[0] ?? content.style,
        text: null,
        name: TOOL_BODY,
      });
  }
  return { ...layout, nodes };
}

function useStudioLayouts(
  frames: RouteLayouts,
  area: StudioArea,
  tool: boolean,
  zinzan: boolean,
): RouteLayouts {
  return useMemo(() => {
    const label = labelForArea.get(area)!;
    const result = { ...frames };
    for (const device of DEVICES) {
      const row = zinzan ? frames[device] : withoutZinZan(frames[device]);
      const selected = selectTab(row, label);
      result[device] = tool ? toolLayout(selected, area) : selected;
    }
    return result;
  }, [frames, area, tool, zinzan]);
}

export type StudioTabs = {
  area: StudioArea;
  select: (area: StudioArea) => void;
  /** Where "Invoices and payouts" leads for this channel; null switches the tab off. */
  invoices: string | null;
  /** The one Zin.Zan switch: on for TNGO's founding brands, and for any channel TNGO's owner
   * switches it on for in Team (channels.zinzan_enabled). */
  zinzan: boolean;
};

/** Binds the tab row: each tab opens its area; "Invoices and payouts" opens the settlements
 * page for channels that have one and is switched off for the others. */
export function bindTabs(
  tree: ReturnType<typeof frameTree>,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
  tabs: StudioTabs,
) {
  const row = tree.section("Studio tabs");
  if (!row) return;
  for (const tab of tree.children(row)) {
    const label = tree.textIn(tab)?.text ?? "";
    const area = areaForLabel.get(label);
    if (area)
      set(tab, {
        onClick: () => tabs.select(area),
        pressed: tabs.area === area,
        label,
      });
    else if (tabs.invoices) set(tab, { href: tabs.invoices, label });
    else set(tab, { onClick: () => undefined, disabled: true, label });
  }
}

/** One Studio frame: the overview with its own bindings, or a tool in the tool panel. */
export function StudioFrame({
  frames,
  tabs,
  overview,
  tool,
}: {
  frames: RouteLayouts;
  tabs: StudioTabs;
  overview?: (
    tree: ReturnType<typeof frameTree>,
    set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
  ) => void;
  tool?: { heading?: string; body: ReactNode };
}) {
  const layouts = useStudioLayouts(frames, tabs.area, Boolean(tool), tabs.zinzan);
  const bindings: DeviceBindings = bindDevices(layouts, (tree, set) => {
    bindTabs(tree, set, tabs);
    if (tool) {
      const body = tree.descendants(tree.root).find((node) => node.name === TOOL_BODY);
      const panel = body && tree.byId.get(body.parent!);
      if (panel) set(tree.textIn(panel), { text: tool.heading ?? labelForArea.get(tabs.area)! });
      set(body, { element: <div className="studioTool">{tool.body}</div>, grow: true });
    } else overview?.(tree, set);
  });
  return <FigmaLayoutView layouts={layouts} bindings={bindings} />;
}
