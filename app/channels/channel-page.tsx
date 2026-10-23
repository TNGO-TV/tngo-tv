import type { ReactNode } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import { ChannelPlay, ChannelRow, ChannelFlares } from "./channel-media";
import type { PublicFlare } from "../../lib/server/brand-flares";
import { BrandFollow } from "../brands/brand-follow";
import "./channel-page.css";
export type ChannelPageProps={
  slug:string;name:string;logo?:string;logoSrcSet?:string;banner?:BrandMediaTile;phoneBanner?:BrandMediaTile;
  films:BrandMediaTile[];stories:BrandMediaTile[];flares:PublicFlare[];about?:string;
  links: {label:string;href:string}[];kind?:"brand"|"creator"|"academy"|"business";actions?:ReactNode;
};
/** Shared Foundations ChannelPage. Data adapters choose the content; layout is never copied. */
export function ChannelPage({slug,name,logo,logoSrcSet,banner,phoneBanner,films,stories,flares,about,links,kind="brand",actions}:ChannelPageProps){
  return <main className="channelPage" data-channel={slug}>
    {banner&&<link rel="preload" as="image" href={banner.image} imageSrcSet={banner.srcSet} imageSizes="100vw" media={phoneBanner?"(min-width:768px)":undefined} fetchPriority="high"/>}
    {phoneBanner&&<link rel="preload" as="image" href={phoneBanner.image} imageSrcSet={phoneBanner.srcSet} imageSizes="100vw" media="(max-width:767px)" fetchPriority="high"/>}
    {!banner&&logo&&<link rel="preload" as="image" href={logo} imageSrcSet={logoSrcSet} imageSizes="(max-width:767px) 120px, 240px" media={phoneBanner?"(min-width:768px)":undefined}/>}
    <section className={`channelBanner ${phoneBanner?"hasPortrait":banner?"hasLandscape":"hasLogoOnly"}`} aria-labelledby="channel-name">
      {!banner&&logo&&<div className="channelBannerLogo"><img src={logo} srcSet={logoSrcSet} sizes="(max-width:767px) 120px, 240px" alt="" width="240" height="80" loading="eager"/></div>}
      {banner&&<picture>
        {phoneBanner&&<source media="(max-width:767px)" srcSet={phoneBanner.srcSet||phoneBanner.image} sizes="100vw"/>}
        <img src={banner.image} srcSet={banner.srcSet} sizes="100vw" alt="" width="2560" height="1440" fetchPriority="high" loading="eager"/>
      </picture>}
      {!banner&&phoneBanner&&<picture className="channelPortraitOnly"><img src={phoneBanner.image} srcSet={phoneBanner.srcSet} sizes="100vw" alt="" width="1080" height="1920" fetchPriority="high"/></picture>}
      <div className="channelIdentity">
        <div className="channelIdentityName">{logo&&<img className="channelMark" src={logo} srcSet={logoSrcSet} sizes="(max-width:767px) 48px, 72px" alt="" width="72" height="72"/>}<h1 id="channel-name">{name}</h1></div>
        <div className="channelActions">{actions||<>{kind==="brand"&&<BrandFollow slug={slug}/>}<ChannelPlay item={films[0]||stories[0]} stories={stories}/></>}</div>
      </div>
    </section>
    <div className="channelContent">
      <ChannelRow title={kind==="academy"?"Courses":"Films"} kind="film" items={films} slug={slug}/>
      <ChannelRow title="Stories" kind="story" items={stories} slug={slug}/>
      <ChannelFlares items={flares} slug={slug} name={name}/>
      {about&&<section className="channelAbout" aria-labelledby="channel-about"><h2 id="channel-about">About</h2><p>{about}</p></section>}
      {links.length>0&&<section className="channelLinks" aria-labelledby="channel-links"><h2 id="channel-links">Links &amp; contact</h2><div>{links.map(link=><a key={link.href} href={link.href} rel={link.href.startsWith("https:")?"noopener noreferrer":undefined} data-tv-focus="">{link.label}</a>)}</div></section>}
    </div>
  </main>;
}
