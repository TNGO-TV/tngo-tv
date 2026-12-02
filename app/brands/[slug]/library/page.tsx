import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RouteLayouts } from "../../../figma-layouts/figma-layout-view";
import layouts from "../../../figma-layouts/data/brands--_slug--library.json";
import { bindDevices } from "../../../figma-layouts/bind";
import { bindFooter } from "../../../figma-layouts/footer";
import { bindMediaRow, type MediaRowItem } from "../../../channels/channel-frame-bindings";
import { brandDisplayName } from "../../../manufacturers/brand-page";
import { getVerifiedBrandChannel } from "../../../../lib/server/founding-brand-channels";
import { getBrandPresentation } from "../../../../lib/server/brand-presentation";
import { BrandLibraryFrame } from "./library-frame";

export const dynamic = "force-dynamic";
const frames = layouts as unknown as RouteLayouts;
type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
};
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const channel = await getVerifiedBrandChannel((await params).slug);
  if (!channel) return {};
  return {
    title: `${channel.name} Video Library | TNGO TV`,
    description: `Browse published videos from ${channel.name}, including instructional videos and earlier releases.`,
    alternates: { canonical: `${channel.channelPath}/library` },
  };
}

/** The brand's video library, drawn from its frames (356:790, 356:871, 356:979): a film search
 * (Video library), all films (Films) and all Stories. Empty panels keep the frame's placeholders. */
export default async function BrandVideoLibraryPage({ params, searchParams }: Props) {
  const channel = await getVerifiedBrandChannel((await params).slug);
  if (!channel) notFound();
  const raw = (await searchParams).q;
  const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
  const name = brandDisplayName(channel);
  const data = await getBrandPresentation(channel);
  const item = (tile: (typeof data.films)[number]): MediaRowItem => ({
    href: tile.href,
    image: tile.image,
    srcSet: tile.srcSet,
    title: tile.title,
    label: tile.label ?? name,
  });
  const films = data.films.map(item);
  const matches = query
    ? films.filter((film) => film.title.toLowerCase().includes(query.toLowerCase()))
    : films;
  const panels: Array<[string, MediaRowItem[]]> = [
    ["Video library", matches],
    ["Films", films],
    ["Stories", data.stories.map(item)],
  ];
  const bindings = bindDevices(frames, (tree, set) => {
    const content = tree.section("Content");
    const headline = content ? tree.textNamed(content, "Channel name") : undefined;
    set(headline, { text: name, heading: "h1" });
    for (const [panelName, items] of panels) {
      const panel = tree.section(panelName);
      if (!panel) continue;
      const group = tree
        .descendants(panel)
        .find((node) => node.name === "film placeholders" || node.name === "story placeholders");
      if (panelName === "Video library")
        set(tree.find(panel, "Input")[0], {
          input: {
            name: "q",
            type: "search",
            label: "Search films",
            action: `${channel.channelPath}/library`,
            value: query,
          },
        });
      bindMediaRow(tree, set, {
        tiles: group ? tree.find(group, "Tile") : [],
        track: group,
        items,
        fit: "contain",
        memberAction: true,
        priorityFirst: panelName === "Video library",
        layout: { direction: "wrap", grow: true },
      });
    }
    bindFooter(tree, set);
  });
  return <BrandLibraryFrame bindings={bindings} />;
}
