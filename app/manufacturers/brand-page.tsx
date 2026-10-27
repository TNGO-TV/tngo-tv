import { ChannelPage } from "../channels/channel-page";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";
export async function BrandPage({channel}:{channel:VerifiedFoundingBrandChannel}){
  const data=await getBrandPresentation(channel);
  const logo=optimizedBrandLogo(channel.logo.hero);
  const links=[...(channel.websiteUrl?[{label:"Website",href:channel.websiteUrl}]:[]),
    ...(channel.contact.officialUrl?[{label:"Contact",href:channel.contact.officialUrl}]:[]),
    ...(channel.socialLinks||[]).map(link=>({label:link.label,href:link.profileUrl}))];
  return <ChannelPage slug={channel.slug} name={channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name} logo={logo.src} logoSrcSet={logo.srcSet}
    banner={data.banner} playItem={data.banner} phoneBanner={data.phoneBanner} films={data.films} stories={data.stories} flares={data.flares} about={data.about} links={links}/>;
}
