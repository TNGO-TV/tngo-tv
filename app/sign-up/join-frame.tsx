import type { ReactNode } from "react";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/sign-up.json";

export function JoinFrame({ title, children }: { title: string; children: ReactNode }) {
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    set(tree.textNamed(tree.root, "Join TNGO"), { text: title, heading: "h1" });
    set(tree.section("Create account"), {
      grow: true,
      element: <section className="joinStage">{children}</section>,
    });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
