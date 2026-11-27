import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { getBrandMedia } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo, realBrandText } from "../../lib/domain/brand-presentation";
import { BrandFrame as FigmaLayoutView } from "./brand-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brands.json";
import { brandsDirectoryBindings } from "./brands-exact-bindings";

export const metadata: Metadata={title:"Brands | TNGO TV",alternates:{canonical:"/brands"}};
export default async function BrandDirectoryPage(){
  const channels=(await getVerifiedFoundingBrandChannels()).filter(channel=>realBrandText(channel.name));
  const media = await getBrandMedia(channels);
  const tiles = new Map(media.tiles.map(tile => [tile.id, tile]));
  const brands = channels.map(channel => {
    const film = media.stills.find(still => still.channelSlug === channel.slug && !still.shortForm);
    const tile = film && tiles.get(film.id);
    const logo = optimizedBrandLogo(channel.logo.hero);
    return { slug: channel.slug, name: channel.slug === "grayboe-rifle-stocks" ? "Grayboe" : channel.name,
      href: channel.channelPath, logo: logo.src, logoSet: logo.srcSet, still: tile?.image, stillSet: tile?.srcSet };
  });
  const frames=layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={brandsDirectoryBindings(frames,brands)}/>;
}
