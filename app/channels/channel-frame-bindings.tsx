import type { ReactNode } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import type { LayoutNode, NodeBinding, RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { ChannelLinkIcons } from "./visitor-channel-links";

export type ChannelFrameData = {
  name: string;
  logo?: string;
  logoPadding?: number;
  banner?: BrandMediaTile;
  phoneBanner?: BrandMediaTile;
  films: BrandMediaTile[];
  stories: BrandMediaTile[];
  flares: Array<{ id: string; alt: string; imagePath: string; href: string; body: string }>;
  news?: Array<{ href: string; image: string; title: string; label?: string; srcSet?: string }>;
  about?: string;
  links: { label: string; href: string }[];
  follow?: ReactNode;
  play?: ReactNode;
};

/** ChannelPage frames (brand, creator and business channels): banner, identity, Follow/Play,
 * the Films / Stories / Flares rows, About and Links & contact. Unfilled slots keep placeholders. */
export function channelFrameBindings(layouts: RouteLayouts, data: ChannelFrameData) {
  return bindDevices(layouts, (tree, set, device) => {
    const banner = tree.section("Channel banner");
    const bannerImage = device === "phone" ? (data.phoneBanner ?? data.banner) : data.banner;
    if (banner && bannerImage)
      set(banner, {
        image: {
          src: bannerImage.image,
          srcSet: bannerImage.srcSet,
          alt: "",
          behind: true,
          fit: "cover",
          priority: true,
        },
      });
    const info = tree.section("Channel info");
    if (info) {
      const name = tree.textNamed(info, "Name");
      // A longer title can draw into unused space up to the inner banner edge.
      const room =
        banner?.box && info.box && name?.box && data.name.length > (name.text ?? "").length
          ? banner.box[0] +
            banner.box[2] -
            (info.box[0] - banner.box[0]) -
            name.box[0] -
            name.box[2]
          : 0;
      const identity = name?.parent ? tree.byId.get(name.parent) : undefined;
      const widen = (node?: { box?: number[] | null }) =>
        room > 0 && node?.box ? node.box[2] + room : undefined;
      set(info, { widen: widen(info) });
      set(identity, { widen: widen(identity) });
      set(name, { text: data.name, heading: "h1", widen: widen(name) });
      set(
        tree.find(info, "Mark slot")[0],
        data.logo
          ? { image: { src: data.logo, alt: "", padding: data.logoPadding } }
          : { placeholder: "mark" },
      );
      for (const button of tree.find(info, "Button")) {
        const label = tree.textIn(button)?.text;
        if (label === "Follow" && data.follow) set(button, { element: data.follow });
        if (label === "Play" && data.play) set(button, { element: data.play });
      }
    }
    const rows: Array<
      [
        string,
        Array<{ href: string; image: string; srcSet?: string; title: string; label?: string }>,
      ]
    > = [
      ["News row", data.news ?? []],
      [
        "Films row",
        data.films.map((item) => ({
          href: item.href,
          image: item.image,
          srcSet: item.srcSet,
          title: item.title,
          label: item.label,
        })),
      ],
      [
        "Stories row",
        data.stories.map((item) => ({
          href: item.href,
          image: item.image,
          srcSet: item.srcSet,
          title: item.title,
          label: item.label,
        })),
      ],
      [
        "Flares row",
        data.flares.map((item) => ({
          href: item.href,
          image: item.imagePath,
          title: item.body || item.alt,
          label: data.name,
        })),
      ],
    ];
    for (const [name, items] of rows) {
      const row = tree.section(name) ?? (name === "News row" ? tree.section("News") : undefined);
      if (!row) continue;
      const tiles = tree.find(row, "Tile");
      const track = tree.find(row, "Horizontal media row")[0];
      const bindItem = (tile: LayoutNode, item: (typeof items)[number], put: typeof set) => {
        put(tile, {
          href: item.href,
          label: item.title,
          snap: true,
          memberAction: name !== "News row",
        });
        if (item.image)
          put(tree.find(tile, "Media")[0], {
            image: {
              src: item.image,
              srcSet: item.srcSet,
              alt: "",
              fit: name === "News row" ? "cover" : "contain",
            },
          });
        put(tree.textNamed(tile, "Title"), { text: item.title });
        if (item.label) put(tree.textNamed(tile, "Meta"), { text: item.label });
      };
      if (track && tiles.length && items.length > tiles.length) {
        const template = tiles[0];
        set(track, {
          listLayout: { direction: "row" },
          list: items.map((item) => {
            const bindings: Record<string, NodeBinding> = {};
            bindItem(template, item, (node, binding) => {
              if (node) bindings[node.id] = binding;
            });
            return { key: item.href, template: template.id, bindings };
          }),
        });
      } else {
        if (track) set(track, { scroller: true });
        tiles.forEach((tile, index) => {
          if (items[index]) bindItem(tile, items[index], set);
        });
      }
    }
    const about = tree.section("About");
    if (about && data.about) set(tree.textIn(about), { text: data.about });
    // Every link shows as an icon with its address behind it, so a long name or URL never stops the page.
    const actions = tree.section("Contact actions");
    if (actions && data.links.length)
      set(actions, {
        grow: true,
        element: <ChannelLinkIcons links={data.links} owner={data.name} />,
      });
    for (const footer of tree.sections("Footer")) {
      const line = tree.textIn(footer);
      if (line?.text)
        set(line, {
          links: line.text.split(/(\s*·\s*)/).map((part) => ({
            text: part,
            href: (
              {
                Terms: "/legal/terms",
                Privacy: "/legal/privacy",
                Community: "/legal/community",
                Copyright: "/legal/copyright",
              } as Record<string, string>
            )[part.trim()],
          })),
        });
    }
  });
}
