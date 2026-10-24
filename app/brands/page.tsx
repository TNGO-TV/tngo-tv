import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { getBrandMedia } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo, realBrandText } from "../../lib/domain/brand-presentation";
import { BrandCarousel } from "./brand-carousel";
export const metadata: Metadata={title:"Brands | TNGO TV",alternates:{canonical:"/brands"}};
export default async function BrandDirectoryPage(){
  const channels=(await getVerifiedFoundingBrandChannels()).filter(channel=>realBrandText(channel.name));
  const brands=await Promise.all(channels.map(async channel=>{
    const media=await getBrandMedia(channel.slug),film=media.stills.find(item=>!item.shortForm);
    const logo=optimizedBrandLogo(channel.logo.hero);
    return {slug:channel.slug,name:channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name,href:channel.channelPath,logo:logo.src,logoSrcSet:logo.srcSet,still:media.tiles.find(item=>item.id===film?.id)};
  }));
  return <main className="brandsOpening">{brands.length?<><BrandCarousel brands={brands}/><section className="brandsList" id="brand-search" aria-labelledby="brands-list-heading">
    <h2 id="brands-list-heading">Brands</h2><div>{brands.map(brand=><a href={brand.href} key={brand.slug} data-tv-focus=""><img src={brand.logo} srcSet={brand.logoSrcSet} sizes="96px" alt="" width="96" height="32" loading="lazy"/><strong>{brand.name}</strong><span aria-hidden="true">›</span></a>)}</div>
  </section></>:<h1 className="brandsEmptyTitle">Brands</h1>}</main>;
}
