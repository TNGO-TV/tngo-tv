import { BrandSocialLinks } from "../../manufacturers/brand-social-links";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedBusinessProfile } from "../../../lib/server/business-public-profiles";
export const dynamic="force-dynamic";
type Props={params:Promise<{slug:string}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const profile=await getPublishedBusinessProfile((await params).slug);if(!profile)return {};
 return {title:profile.name+" | Business | TNGO TV",description:profile.description,alternates:{canonical:profile.channelPath},openGraph:{title:profile.name,description:profile.description,url:profile.channelPath,images:[{url:profile.hero.image,alt:profile.hero.alt}]}};
}
export default async function BusinessPage({params}:Props){
 const profile=await getPublishedBusinessProfile((await params).slug);if(!profile)notFound();
 return <main className="officialChannelPage">
  <section className="brandChannelMasthead" aria-labelledby="business-title">
   <div className="brandChannelArtwork"><picture><source media="(max-width:600px)" srcSet={profile.hero.mobileImage}/><img src={profile.hero.image} alt={profile.hero.alt} fetchPriority="high"/></picture></div>
   <div className="brandChannelIdentity">
    <div className="brandChannelLogo brandChannelLogo--light"><img src={profile.logo.image} alt={profile.logo.alt}/></div>
    <div className="brandChannelName"><h1 className="brandChannelTitle" id="business-title">{profile.name}</h1></div>
    <div className="brandChannelLinks">{profile.websiteUrl&&<a className="brandWebsite" href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">Visit website <span aria-hidden="true">↗</span></a>}<BrandSocialLinks slug={profile.slug} brandName={profile.name} /></div>
   </div>
  </section>
  <nav className="brandChannelActions" aria-label="Business page sections"><a href="#about-business">About</a>{profile.services.length>0&&<a href="#business-services">Products &amp; services</a>}{profile.updates.length>0&&<a href="#business-updates">Stories &amp; updates</a>}{profile.officialContactUrl&&<a href="#business-contact">Contact</a>}</nav>
  <section className="officialEditorialSeparation" id="about-business"><h2>About {profile.name}</h2><p>{profile.description}</p><p>{profile.disclosure}</p>{profile.relationshipDisclosure&&<p><b>Material relationship: </b>{profile.relationshipDisclosure}</p>}</section>
  {profile.services.length>0&&<section id="business-services" aria-labelledby="business-services-heading"><div className="officialEditorialSeparation"><h2 id="business-services-heading">Products &amp; services</h2></div><div className="brandUpdates">{profile.services.map((service,index)=><a key={index} href={service.url} target="_blank" rel="noopener noreferrer"><h3>{service.title}</h3><p>{service.description}</p><b>View details <span aria-hidden="true">↗</span></b></a>)}</div></section>}
  {profile.updates.length>0&&<section id="business-updates" aria-labelledby="business-updates-heading"><div className="officialEditorialSeparation"><h2 id="business-updates-heading">Stories &amp; updates</h2></div><div className="brandUpdates">{profile.updates.map((update,index)=><a key={index} href={update.url} target="_blank" rel="noopener noreferrer"><h3>{update.title}</h3><p>{update.description}</p><b>Read more <span aria-hidden="true">↗</span></b></a>)}</div></section>}
  {profile.officialContactUrl&&<section className="officialEditorialSeparation" id="business-contact"><h2>Contact &amp; enquiries</h2><a className="brandWebsite" href={profile.officialContactUrl} target="_blank" rel="noopener noreferrer">Contact {profile.name} <span aria-hidden="true">↗</span></a></section>}
 </main>;
}
