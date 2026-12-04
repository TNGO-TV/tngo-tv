import type {
  Device,
  DeviceBindings,
  FrameLayout,
  LayoutNode,
  NodeBinding,
  RouteLayouts,
} from "./figma-layout-view";

export const DEVICES: Device[] = ["phone", "desktop", "tv"];

/** Tree helpers over one device's frame data, for binding records onto named nodes. */
export function frameTree(layout: FrameLayout) {
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const kids = new Map<string, LayoutNode[]>();
  for (const node of layout.nodes)
    if (node.parent && node.visible)
      kids.set(node.parent, [...(kids.get(node.parent) ?? []), node]);
  const children = (node: LayoutNode) => kids.get(node.id) ?? [];
  const descendants = (node: LayoutNode): LayoutNode[] =>
    children(node).flatMap((child) => [child, ...descendants(child)]);
  // Frame layer names may carry a data annotation after " · " (e.g. "Title · slide.channel.name").
  const base = (node: LayoutNode) => node.name.split(" · ")[0];
  const find = (scope: LayoutNode, name: string) =>
    descendants(scope).filter((node) => base(node) === name);
  const section = (name: string) =>
    layout.nodes.find((node) => node.visible && base(node) === name && node.text === null);
  const sections = (name: string) =>
    layout.nodes.filter((node) => node.visible && base(node) === name && node.text === null);
  const textNamed = (scope: LayoutNode, name: string) =>
    descendants(scope).find((node) => node.text !== null && base(node) === name);
  const textIn = (scope: LayoutNode) => descendants(scope).find((node) => node.text !== null);
  return {
    root: layout.nodes[0],
    byId,
    children,
    descendants,
    base,
    find,
    section,
    sections,
    textNamed,
    textIn,
  };
}

/** Runs one binder per device and collects its bindings. */
export function bindDevices(
  layouts: RouteLayouts,
  binder: (
    tree: ReturnType<typeof frameTree>,
    set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
    device: Device,
  ) => void,
): DeviceBindings {
  const result: DeviceBindings = {};
  for (const device of DEVICES) {
    const bindings: Record<string, NodeBinding> = {};
    binder(
      frameTree(layouts[device]),
      (node, binding) => {
        if (node) bindings[node.id] = { ...bindings[node.id], ...binding };
      },
      device,
    );
    result[device] = bindings;
  }
  return result;
}

/** Footer and link lines such as "TNGO TV  ·  Legal  ·  Your account" keep the frame's text
 * and become links for each named destination. */
export function linkLine(text: string, routes: Record<string, string>) {
  return text.split(/(\s*·\s*)/).map((part) => ({ text: part, href: routes[part.trim()] }));
}
