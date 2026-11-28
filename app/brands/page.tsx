import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { optimizedBrandLogo, publicImageVariants } from "../../lib/domain/brand-presentation";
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
      stillSet: channel.hero.image ? publicImageVariants(channel.hero.image, 960) : undefined,
    };
  });
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={brandsDirectoryBindings(frames, brands)} />;
}
