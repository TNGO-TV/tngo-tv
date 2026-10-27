import { ChannelPage } from "../channels/channel-page";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";
/**
 * Owner order, 27 Oct 2026: brand pages are the Figma layout with placeholders only, with no
 * brand media and no filling, until the owner says the team's walk of the site is finished.
 * Set to false only on the owner's word.
 */
export const BRAND_MEDIA_ON_HOLD = true;

export async function BrandPage({channel}:{channel:VerifiedFoundingBrandChannel}){
  const name=channel.slug==="grayboe-rifle-stocks"?"Grayboe":channel.name;
  if(BRAND_MEDIA_ON_HOLD)return <ChannelPage slug={channel.slug} name={name} films={[]} stories={[]} flares={[]} links={[]}/>;
  const data=await getBrandPresentation(channel);
  const logo=optimizedBrandLogo(channel.logo.hero);
  const links=[...(channel.websiteUrl?[{label:"Website",href:channel.websiteUrl}]:[]),
    ...(channel.contact.officialUrl?[{label:"Contact",href:channel.contact.officialUrl}]:[]),
    ...(channel.socialLinks||[]).map(link=>({label:link.label,href:link.profileUrl}))];
  return <ChannelPage slug={channel.slug} name={name} logo={logo.src} logoSrcSet={logo.srcSet}
    banner={data.banner} playItem={data.banner} phoneBanner={data.phoneBanner} films={data.films} stories={data.stories} flares={data.flares} about={data.about} links={links}/>;
}
