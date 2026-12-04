import type { frameTree } from "../../../figma-layouts/bind";
import type { Device, LayoutNode, NodeBinding } from "../../../figma-layouts/figma-layout-view";

/** Only the paint of the repeated controls and empty tiles is exported. Text, interaction,
 * published images and the film itself belong to their existing live layers. */
export function bindFilmSurfaces(
  tree: ReturnType<typeof frameTree>,
  device: Device,
  set: (node: LayoutNode | undefined, binding: NodeBinding) => void,
) {
  const mode = device === "phone" ? "phone" : "wide";
  const paint = (node: LayoutNode | undefined, name: string) =>
    set(node, { surfaceAsset: `/figma-assets/player-surfaces/${name}.png` });
  for (const name of ["Actions", "Playback", "Menu"]) {
    for (const row of tree.sections(name)) set(row, { surfaceClip: "row" });
  }
  if (device === "phone") {
    const swipe = tree.section("Films — swipe");
    if (swipe) set(swipe, { surfaceClip: "swipe" });
  }
  const symbol = (node: LayoutNode | undefined, name: string) =>
    set(node, { symbolAsset: `/figma-assets/player-surfaces/${name}.png` });
  symbol(tree.section("Icon/Search"), `${mode}-search`);
  symbol(tree.section("Icon/Play"), `${mode}-play`);
  if (device === "phone") {
    symbol(tree.section("TNGO wordmark"), "phone-wordmark");
    const bar = tree.section("Bottom bar / Phone");
    if (bar) {
      paint(bar, "phone-bar");
      for (const item of tree.find(bar, "Bottom bar item")) {
        const label = tree.textIn(item)?.text;
        const icon = tree.find(item, "Icon")[0];
        if (!label || !icon?.box) continue;
        // The native Brands vector has two distinct fractional pixel origins.
        const phase =
          label === "Brands" && Math.round((icon.box[0] % 1) * 1024) === 204 ? "-204" : "";
        symbol(icon, `nav-${label.toLowerCase()}${phase}`);
      }
    }
  }
  const watch = tree.sections("Tab").find((node) => tree.textIn(node)?.text === "Watch");
  if (watch) paint(tree.find(watch, "Underline")[0], `${mode}-underline`);
  const labels = [
    "Sign in",
    "Join TNGO",
    "Captions",
    "Full screen",
    "Flip",
    "Hit",
    "Miss",
    "Bunker",
  ];
  for (const node of tree.sections("Button")) {
    const label = tree.textIn(node)?.text;
    if (!label || !labels.includes(label)) continue;
    const name =
      device === "phone" && ["Hit", "Miss", "Bunker"].includes(label)
        ? "secondary"
        : label.toLowerCase().replaceAll(" ", "-");
    paint(node, `${mode}-${name}`);
  }
  const films = tree.section("Films");
  if (!films) return;
  tree.find(films, "Tile").forEach((tile, index) => {
    const media = tree.find(tile, "Media")[0];
    if (!media) return;
    // The middle tile has two distinct native origins one 1024th of a pixel apart.
    const phase =
      index === 1 && device !== "phone" && media.box
        ? `-${Math.round((media.box[0] % 1) * 1024)}`
        : "";
    paint(media, device === "phone" ? "phone-tile" : `${device}-tile-${index + 1}${phase}`);
    paint(
      tree.find(media, "Slot type")[0],
      device === "phone" ? "phone-chip" : `wide-chip-${index + 1}`,
    );
  });
}
