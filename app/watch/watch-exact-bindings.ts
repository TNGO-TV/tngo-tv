import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../academy/academy-exact-bindings";
import type { WatchTile } from "./watch-ui";

export type WatchRows = { films: WatchTile[]; stories: WatchTile[]; flares: WatchTile[] };
const ROWS = ["Films", "Stories", "Flares"] as const;

/** Watch frames (82:13101 family): the format tabs, each row's More and its tiles bind to the
 * published catalogue; tiles without a published item keep the frame's placeholder. */
export function watchBindings(
  layouts: RouteLayouts,
  rows: WatchRows,
  query: string,
  more: Record<string, string>,
) {
  const leadingImageRow = ROWS.find(
    (heading) => rows[heading.toLowerCase() as keyof WatchRows][0]?.image,
  );
  return bindDevices(layouts, (tree, set) => {
    const menu = tree.section("Section menu");
    if (menu)
      for (const tab of tree.find(menu, "Tab")) {
        const label = tree.textIn(tab)?.text?.toLowerCase();
        if (label && ["films", "stories", "flares"].includes(label))
          set(tab, { href: `/watch?${query}tab=${label}#watch-${label}` });
      }
    for (const heading of ROWS) {
      const section = tree.section(heading);
      if (!section) continue;
      const header = tree.find(section, "Row header")[0];
      if (header) set(tree.find(header, "More")[0], { href: more[heading] });
      const items = rows[heading.toLowerCase() as keyof WatchRows];
      tree.find(section, "Tile").forEach((tile, index) => {
        const item = items[index];
        if (!item) return;
        set(tile, { href: item.href, label: item.title });
        set(tree.find(tile, "Media")[0], {
          image: {
            src: item.image,
            srcSet: item.srcSet,
            alt: "",
            priority: index === 0 && heading === leadingImageRow,
          },
        });
        set(tree.textNamed(tile, "Title"), { text: item.title });
        set(tree.textNamed(tile, "Meta"), { text: item.channelName });
      });
    }
    bindFooter(tree, set);
  });
}
