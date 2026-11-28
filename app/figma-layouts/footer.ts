import type { LayoutNode, NodeBinding } from "./figma-layout-view";
import { linkLine, type frameTree } from "./bind";

export const footerRoutes = {
  "TNGO TV": "/",
  Legal: "/legal",
  "Your account": "/account",
  Terms: "/legal/terms",
  Privacy: "/legal/privacy",
  Contact: "/advertise",
};

/** Footer link lines such as "TNGO TV · Legal · Your account" link each named destination. */
export function bindFooter(
  tree: ReturnType<typeof frameTree>,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
) {
  for (const footer of tree.sections("Footer")) {
    const line = tree.textIn(footer);
    if (line?.text) set(line, { links: linkLine(line.text, footerRoutes) });
  }
}
