import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../academy/academy-exact-bindings";

export type CreatorFormatItem = {
  href: string;
  image?: string | null;
  title: string;
  alt?: string | null;
};
const tools: Record<string, string> = {
  "Your channel": "/creators/onboarding?step=channel",
  "Creator Studio": "/brand-studio",
  Payouts: "/creators/onboarding?step=payouts",
};

/** Creator home frames (191:159 family): Get started opens sign-up, the three creator tools link
 * to onboarding and Studio, and each format tile shows its newest published item. */
export function creatorHomeBindings(
  layouts: RouteLayouts,
  signUpPath: string,
  formats: Record<"Films" | "Stories" | "Flares", CreatorFormatItem | undefined>,
) {
  return bindDevices(layouts, (tree, set) => {
    for (const button of tree.find(tree.root, "Button"))
      if (tree.textIn(button)?.text === "Get started") set(button, { href: signUpPath });
    const toolRow = tree.section("Creator tools");
    if (toolRow)
      for (const tool of tree.children(toolRow))
        if (tools[tree.base(tool)]) set(tool, { href: tools[tree.base(tool)] });
    // The creator frame's slots carry no size labels; name their kinds for the placeholder rule.
    set(tree.section("Hero"), { placeholder: "banner" });
    const formatRow = tree.section("Formats");
    if (formatRow)
      for (const format of tree.children(formatRow)) {
        const item = formats[tree.base(format) as keyof typeof formats];
        const tile = tree.find(format, "Tile")[0];
        if (tile)
          set(tree.find(tile, "Media")[0], {
            placeholder: { Films: "film", Stories: "story", Flares: "flare" }[tree.base(format)],
          });
        if (!item || !tile) continue;
        set(tile, { href: item.href, label: item.title });
        if (item.image)
          set(tree.find(tile, "Media")[0], {
            image: { src: item.image, alt: item.alt || item.title },
          });
      }
    bindFooter(tree, set);
  });
}
