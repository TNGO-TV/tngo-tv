import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";

export type PolicyLink = { key: string; title: string };

/** Legal index frames: each policy row links to its published policy, titled as published. */
export function legalIndexBindings(layouts: RouteLayouts, policies: PolicyLink[]) {
  return bindDevices(layouts, (tree, set) => {
    const content = tree.section("Content");
    if (!content) return;
    const rows = tree.children(content).filter((node) => node.text === null);
    rows.forEach((row, index) => {
      const policy = policies[index];
      if (!policy) return;
      set(row, { href: `/legal/${policy.key}`, label: policy.title });
      set(tree.textIn(row), { cmsText: true, text: policy.title });
    });
  });
}
