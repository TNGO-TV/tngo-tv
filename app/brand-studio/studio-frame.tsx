"use client";
import { type ReactNode, useMemo } from "react";
import {
  FigmaLayoutView,
  type DeviceBindings,
  type Device,
  type FrameLayout,
  type LayoutNode,
  type NodeBinding,
  type RouteLayouts,
} from "../figma-layouts/figma-layout-view";
import { bindDevices, DEVICES, frameTree } from "../figma-layouts/bind";
import offeredLayouts from "../figma-layouts/data/brand-studio-zinzan-offered.json";
import selectedLayouts from "../figma-layouts/data/brand-studio-zinzan-selected.json";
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

// The phone bar uses the same six exported 24px components as the public navigation.
// Paint each icon as a unit so its individual strokes share one coordinate system.
const phoneNavArtwork: Record<string, string> = {
  "61:57": "/homepage/phone-imgVector.svg",
  "61:60": "/homepage/phone-imgVector1.svg",
  "61:64": "/homepage/phone-imgVector2.svg",
  "61:68": "/homepage/phone-imgVector3.svg",
  "61:72": "/homepage/phone-imgVector4.svg",
  "61:76": "/homepage/phone-imgVector5.svg",
};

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
function toolLayout(layout: FrameLayout): FrameLayout {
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
  const bodyHeight = 46;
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
    if (removed.has(node.id)) continue;
    const box = node.box && [...node.box];
    if (box && below.has(node.id)) box[1] += shift;
    if (box && (node === tree.root || node === content)) box[3] += shift;
    if (box && node === panel) box[3] = panelHeight;
    nodes.push({ ...node, box });
    if (node === heading)
      nodes.push({
        id: `${panel.id}:tool`,
        parent: panel.id,
        visible: true,
        box: [heading.box![0], bodyTop, heading.box![2], bodyHeight],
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
    const offered = frames.route === "/brand-studio" && zinzan;
    if (offered && area === "zinzan") return selectedLayouts as unknown as RouteLayouts;
    const overview = offered ? (offeredLayouts as unknown as RouteLayouts) : frames;
    if (area === "overview") return overview;
    const label = labelForArea.get(area)!;
    const result = { ...overview };
    for (const device of DEVICES) {
      const selected = selectTab(overview[device], label);
      result[device] = tool ? toolLayout(selected) : selected;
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

/** Bind isolated frame artwork while keeping the underlying controls in the live tree. */
function bindStudioArtwork(
  tree: ReturnType<typeof frameTree>,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
  device: Device,
  area: StudioArea,
  layout: FrameLayout,
) {
  set(tree.section("Icon/Search"), {
    element: <span className="studioSearchArtwork" aria-hidden="true" />,
  });
  if (area === "overview") {
    for (const field of tree.sections("Input")) {
      if (field.box && Number.isInteger(field.box[1]))
        set(field, { decoration: { surface: "studio-field-rim" } });
    }
    for (const button of tree.sections("Button")) {
      if (button.box?.[3] === 46) {
        const surface = Number.isInteger(button.box[1])
          ? "studio-action"
          : "studio-action-fractional";
        set(button, { decoration: { surface } });
      }
    }
  }
  const tabRow = tree.section("Studio tabs");
  if (tabRow && (area === "overview" || area === "zinzan")) {
    for (const line of tree.find(tabRow, "Underline")) {
      if (line.box && layout.styles[line.style].fills.length) {
        const surface = line.box[0] % 1 === 0 ? "studio-tab" : "studio-tab-half";
        set(line, { decoration: { surface } });
      }
    }
  }
  if (device !== "phone") {
    const header = tree.children(tree.root).find((node) => node.name.startsWith("Header"));
    if (header) {
      for (const node of tree.descendants(header)) {
        const label = node.name === "Button" ? tree.textIn(node)?.text : null;
        if (label === "Sign in" || label === "Join TNGO")
          set(node, {
            decoration: { surface: label === "Sign in" ? "studio-sign-in" : "studio-join" },
          });
        if (node.name === "Underline" && layout.styles[node.style].fills.length)
          set(node, { decoration: { surface: "studio-underline" } });
      }
    }
  }
  if (device === "phone") {
    if (area === "overview") {
      for (const name of ["Channel library", "Public identity", "Submission review"]) {
        const panel = tree.section(name);
        if (panel?.box && (panel.box[1] + panel.box[3]) % 1 === 0.375)
          set(panel, {
            decoration: {
              surface: panel.box[1] % 1 === 0 ? "studio-panel-end" : "studio-panel",
            },
          });
      }
      const bar = tree.section("Bottom bar / Phone");
      if (bar?.box && bar.box[1] % 1 === 0.375)
        set(bar, { decoration: { surface: "studio-bar-start" } });
      for (const field of tree.sections("Input")) {
        if (field.box?.[2] === 326 && field.box[1] % 1 === 0.375) {
          if (field.box[3] === 48) set(field, { decoration: { surface: "studio-input" } });
          if (field.box[3] === 96) set(field, { decoration: { surface: "studio-description" } });
        }
      }
    }
    const table = tree.section("Data table");
    if (table && area === "overview") {
      for (const row of tree.children(table)) {
        if (
          row.name.startsWith("Record placeholder") &&
          row.box?.[2] === 326 &&
          row.box[3] === 74 &&
          row.box[1] % 1 === 0.375
        )
          set(row, { decoration: { surface: "studio-record" } });
      }
    }
    for (const item of tree.sections("Bottom bar item")) {
      for (const child of tree.children(item)) {
        const src = child.component && phoneNavArtwork[child.component];
        if (src) {
          const column = Object.keys(phoneNavArtwork).indexOf(child.component!);
          const phase = child.box![1] % 1;
          const surface =
            phase === 0 ? "studio-nav" : phase === 0.375 ? "studio-nav-fractional" : undefined;
          set(child, {
            ...(surface ? { decoration: { surface, offsetX: -25 * column } } : {}),
            element: (
              <span
                aria-hidden="true"
                style={{ background: `center / contain no-repeat url(${src})` }}
              />
            ),
          });
        }
      }
    }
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
  const bindings: DeviceBindings = bindDevices(layouts, (tree, set, device) => {
    if (frames.route === "/brand-studio")
      bindStudioArtwork(tree, set, device, tabs.area, layouts[device]);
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
