import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { getBrandMedia } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo, realBrandText } from "../../lib/domain/brand-presentation";
import { BrandDirectoryFrame } from "./brand-directory-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brands.json";
import { brandsDirectoryBindings } from "./brands-exact-bindings";

export const metadata: Metadata={title:"Brands | TNGO TV",alternates:{canonical:"/brands"}};
export default async function BrandDirectoryPage(){
  const channels=(await getVerifiedFoundingBrandChannels()).filter(channel=>realBrandText(channel.name));
  const brands=await Promise.all(channels.map(async channel=>{
    const media=await getBrandMedia(channel.slug),film=media.stills.find(item=>!item.shortForm);
    return {slug:channel.slug,name:channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name,href:channel.channelPath,logo:optimizedBrandLogo(channel.logo.hero).src,still:media.tiles.find(item=>item.id===film?.id)?.image};
  }));
  const frames=layouts as unknown as RouteLayouts;
  return <BrandDirectoryFrame bindings={brandsDirectoryBindings(frames,brands)}/>;
}
