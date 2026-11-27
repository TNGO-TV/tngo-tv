import { BrandFrame as FigmaLayoutView } from "../brands/brand-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { listNewsArticles } from "../../lib/server/news";
import { homeNewsStory } from "../../lib/server/home-news";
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
// Square marks cut from a brand's own logo artwork, for brands whose wordmark is too wide for the frame's square mark slot.
const SQUARE_MARKS: Record<string, string> = { "archon-firearms": "/brands/logos/archon-mark-480.webp" };

export async function BrandPage({channel}:{channel:VerifiedFoundingBrandChannel}){
  const name=channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name;
  const data=await getBrandPresentation(channel);
  const logo=SQUARE_MARKS[channel.slug]??(channel.logo.hero?optimizedBrandLogo(channel.logo.hero).src:undefined);
  const links=[...(channel.websiteUrl?[{label:"Website",href:channel.websiteUrl}]:[]),
    ...(channel.contact.officialUrl?[{label:"Contact",href:channel.contact.officialUrl}]:[]),
    ...(channel.socialLinks||[]).map(link=>({label:link.label,href:link.profileUrl}))];
  const first=data.banner??data.films[0]??data.stories[0];
  // The banner is the brand's own hero artwork; without it, the featured film's still.
  const hero=channel.hero.image?{id:"channel-banner",title:name,image:channel.hero.image,href:channel.channelPath,width:2560,height:1440}:undefined;
  const label=(tile:typeof data.films[number])=>({...tile,label:tile.label??name});
  const frames=layouts as unknown as RouteLayouts;
  const hasNewsRow = [frames.phone, frames.desktop, frames.tv].some(frame =>
    frame?.nodes?.some(node => node.visible && node.text === null && /^(News|News row)( ·|$)/.test(node.name)));
  const articles = hasNewsRow ? await listNewsArticles({brandSlug:channel.slug,limit:4}) : [];
  const news = articles.map(article => {
    const story = homeNewsStory(article);
    return {href:story.href,title:story.headline,image:story.image ?? "",srcSet:story.srcSet,label:story.date};
  });
  return <FigmaLayoutView layouts={frames} bindings={channelFrameBindings(frames,{name,logo,news,banner:hero??data.banner,
    phoneBanner:hero&&channel.hero.mobileImage?{...hero,image:channel.hero.mobileImage}:data.phoneBanner??hero,
    films:data.films.map(label),stories:data.stories.map(label),flares:data.flares.map(flare=>({...flare,href:"/watch?tab=flares#watch-flares"})),about:data.about,links,
    follow:<BrandFollow slug={channel.slug}/>,play:first?<ChannelPlay item={first} stories={data.stories}/>:undefined})}/>;
}
