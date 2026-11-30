import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { optimizedBrandLogo, packagedStillSet } from "../../lib/domain/brand-presentation";
import { BrandFrame as FigmaLayoutView } from "./brand-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brands.json";
import { brandsDirectoryBindings } from "./brands-exact-bindings";

export const metadata: Metadata = {
  title: "Brands | TNGO TV",
  alternates: { canonical: "/brands" },
};
export default async function BrandDirectoryPage() {
  const channels = await getVerifiedFoundingBrandChannels();
  const brands = channels.map((channel) => {
    const logo = optimizedBrandLogo(channel.logo.hero);
    return {
      slug: channel.slug,
      name: channel.slug === "grayboe-rifle-stocks" ? "Grayboe" : channel.name,
      href: channel.channelPath,
      logo: logo.src,
      logoSet: logo.srcSet,
      still: channel.hero.image,
      stillSet: packagedStillSet(channel.hero.image),
    };
  });
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={brandsDirectoryBindings(frames, brands)} />;
}
