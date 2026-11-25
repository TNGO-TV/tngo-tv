import { BrandChannelFrame } from "./brand-channel-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brands--_slug.json";
import { channelFrameBindings } from "../channels/channel-frame-bindings";
import { ChannelPlay } from "../channels/channel-media";
import { BrandFollow } from "../brands/brand-follow";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";

/**
 * Owner order, 24 Nov 2026 (lifting the 27 Oct hold): brand pages show the brand's approved media.
 * The approved ChannelPage frame (55:14 family): banner, name, mark, Follow and Play, the brand's
 * released films, stories and flares, About and links. Slots with no approved media keep the
 * frame's placeholders; nothing is filled in on a brand's behalf.
 */
export async function BrandPage({channel}:{channel:VerifiedFoundingBrandChannel}){
  const name=channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name;
  const data=await getBrandPresentation(channel);
  const logo=channel.logo.hero?optimizedBrandLogo(channel.logo.hero).src:undefined;
  const links=[...(channel.websiteUrl?[{label:"Website",href:channel.websiteUrl}]:[]),
    ...(channel.contact.officialUrl?[{label:"Contact",href:channel.contact.officialUrl}]:[]),
    ...(channel.socialLinks||[]).map(link=>({label:link.label,href:link.profileUrl}))];
  const first=data.banner??data.films[0]??data.stories[0];
  // The banner is the brand's own hero artwork; without it, the featured film's still.
  const hero=channel.hero.image?{id:"channel-banner",title:name,image:channel.hero.image,href:channel.channelPath,width:2560,height:1440}:undefined;
  const label=(tile:typeof data.films[number])=>({...tile,label:tile.label??name});
  const frames=layouts as unknown as RouteLayouts;
  return <BrandChannelFrame bindings={channelFrameBindings(frames,{name,logo,banner:hero??data.banner,
    phoneBanner:hero&&channel.hero.mobileImage?{...hero,image:channel.hero.mobileImage}:data.phoneBanner??hero,
    films:data.films.map(label),stories:data.stories.map(label),flares:data.flares.map(flare=>({...flare,href:"/watch?tab=flares#watch-flares"})),about:data.about,links,
    follow:<BrandFollow slug={channel.slug}/>,play:first?<ChannelPlay item={first} stories={data.stories}/>:undefined})}/>;
}
