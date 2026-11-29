import type { ReactNode } from "react";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";

/** /legal/[policy] (Policy frames 360:1695 family): title, version and effective date, the
 * policy text (grows with the document) and All policies. */
export function policyBindings(
  layouts: RouteLayouts,
  input: { title: string; version: string; document: ReactNode },
) {
  return bindDevices(layouts, (tree, set) => {
    bindFooter(tree, set);
    const content = tree.section("Content") ?? tree.root;
    set(
      tree
        .children(content)
        .find((node) => node.text !== null && tree.base(node) === "Policy title"),
      { cmsText: true, text: input.title, heading: "h1", grow: true },
    );
    const version = tree.section("Policy version");
    if (version)
      set(tree.textNamed(version, "Version"), { cmsText: true, text: input.version, grow: true });
    const body = tree.section("Policy document");
    if (body) set(tree.textNamed(body, "Policy content"), { element: input.document, grow: true });
    const related = tree.section("Related policies");
    if (related) set(tree.find(related, "Button")[0], { href: "/legal", label: "All policies" });
  });
}
