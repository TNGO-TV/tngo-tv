/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigation preserves verified Studio and course journeys across vinext routes. */
'use client';
import { useEffect,useState,type MouseEvent as ReactMouseEvent } from 'react';
import type { HomepageContent,HomeSection,HomeAction } from '../lib/domain/homepage';
import { HomeMediaPlayer } from './home-media-player';
import { HomepagePartnerSlot } from './homepage-partner-slot';
import { SiteHeader } from './site-header';
import { TngoAgeGate,useTngoAgeGate } from './age-gate';
import { HomeNews } from './home-news';
import { HomeLiveEvents } from './home-live-events';
import { HomePhotoCredit } from './homepage-photo';
import './destination-visual.css';
function Heading({s}:{s:HomeSection}){return <><p className="eyebrow">{s.label}</p><h2>{s.title}</h2><p>{s.text}</p></>;}
function Actions({actions}:{actions:HomeAction[]}){return <div className="destinationActions">{actions.map((a,i)=><a key={i} className={i===0?'primary':'ghost'} href={a.href}>{a.label}</a>)}</div>;}
export function HomepageView({content,preview=false}:{content:HomepageContent;preview?:boolean}) {
 const enabledSectionIds = new Set(content.sections.filter(section => section.enabled).map(section => section.id));
 const {accepted,accept}=useTngoAgeGate();const [socialProfiles,setSocialProfiles]=useState<Array<{provider:string;label:string;profileUrl:string}>>([]);
 useEffect(()=>{if(preview)return;let active=true;fetch('/api/v1/tngo-socials',{cache:'no-store'}).then(r=>r.ok?r.json() as Promise<{profiles?:Array<{provider:string;label:string;profileUrl:string}>}>:null).then(r=>{if(active)setSocialProfiles(r?.profiles??[])}).catch(()=>{});return()=>{active=false}},[preview]);
 function watchFeaturedFilm(event:ReactMouseEvent<HTMLAnchorElement>){if(event.currentTarget.getAttribute('href')!=='#watch')return;const playButton=document.querySelector<HTMLButtonElement>('#watch .homePlayerPlayCue');if(!playButton)return;event.preventDefault();playButton.click();document.getElementById('watch')?.scrollIntoView({behavior:'smooth',block:'start'});}
 return <main className="homeBroadcast mediaHome" id="top">{!preview&&<TngoAgeGate accepted={accepted} onAccept={accept}/>}<SiteHeader home eventsAvailable={enabledSectionIds.has("events")}/>{content.sections.filter(s=>s.enabled).map(s=>{
 switch(s.id){
 case 'hero':return <section key={s.id} className="broadcastHero mediaStoryHero">{s.image.src&&<img className="broadcastHeroImage" src={s.image.src} alt={s.image.alt} fetchPriority="high"/>}<div className="broadcastHeroShade"/><div className="broadcastHeroCopy"><p className="eyebrow">{s.label}</p><h1>{s.title.split('\n').map((line,i,all)=><span key={i}>{i===all.length-1?<em>{line}</em>:line}{i<all.length-1&&<br/>}</span>)}</h1><p>{s.text}</p><div className="heroActions">{s.actions.map((a,i)=>(['#watch', '#explore'].includes(a.href) && !enabledSectionIds.has(a.href.slice(1))) ? null : <a key={i} className={i===0?'primary':'ghost'} href={a.href} onClick={watchFeaturedFilm}>{i===0&&<span aria-hidden="true">▶ &nbsp;</span>}{a.label}</a>)}</div></div><div className="broadcastSignature"><span>{s.detail}</span><HomePhotoCredit image={s.image}/></div></section>;
 case 'explore':return <nav key={s.id} className="mediaExploreRail" id="explore" aria-label="Explore TNGO">{s.items.map(i=><a key={i.id} href={i.href}><span>{i.label}</span><strong>{i.title}</strong><small>{i.text}</small></a>)}</nav>;
 case 'news':return <HomeNews key={s.id} section={s}/>;
 case 'events':return <HomeLiveEvents key={s.id} section={s}/>;
 case 'watch':return <section key={s.id} className="playerSection" id="watch"><div className="playerIntro"><p className="eyebrow red">{s.label}</p><h2>{s.title}</h2><p>{s.text}</p></div><HomeMediaPlayer eyebrow={s.label} title={s.detail||s.title} source={s.video||undefined} captions={s.captions||undefined} poster={s.image.src} artwork={s.image.src} sourceDisclosure={s.image.credit}/>{(s.image.creditUrl||s.image.license)&&<HomePhotoCredit image={s.image}/>}</section>;
 case 'shooting-sports':return <section key={s.id} className="homeVisualGateway homeSportsGateway" id={s.id}><div><Heading s={s}/><p className="upcomingLabel">{s.detail}</p><Actions actions={s.actions}/></div>{s.image.src&&<figure className="gatewaySportsPhoto"><img src={s.image.src} alt={s.image.alt} loading="lazy"/><HomePhotoCredit image={s.image}/></figure>}</section>;
 case 'academy':return <section key={s.id} className="mediaAcademy" id={s.id}><div><Heading s={s}/><Actions actions={s.actions}/></div><div className="mediaCourseList"><p className="eyebrow">{s.detail}</p>{s.items.map(i=><a key={i.id} href={i.href}><span><strong>{i.title}</strong><small>{i.text}</small></span><b aria-hidden="true">↗</b></a>)}</div></section>;
 case 'coming-up':return <div key={s.id}><section className="mediaComingUp" id={s.id}><div className="mediaComingHeading"><Heading s={s}/></div><div className="mediaComingList">{s.items.map(i=><article key={i.id} id={i.id}><p className="eyebrow">{i.label}</p><h3>{i.title}</h3><p>{i.text}</p><span>{i.source}</span>{i.href&&<a href={i.href}>Explore →</a>}{i.image.src&&<><img className="homeComingImage" src={i.image.src} alt={i.image.alt} loading="lazy"/><HomePhotoCredit image={i.image}/></>}</article>)}</div></section><HomepagePartnerSlot slot="home_after_origin" enabled={accepted&&!preview}/><div className="partnerPlacementPair"><HomepagePartnerSlot slot="home_after_hunting" enabled={accepted&&!preview}/><HomepagePartnerSlot slot="home_before_events" enabled={accepted&&!preview}/></div></div>;
 case 'creators':return <section key={s.id} className="mediaCreatorInvitation" id={s.id}><div><Heading s={s}/><Actions actions={s.actions}/></div><div className="mediaCreatorAside">{s.image.src&&<><img className="homeComingImage" src={s.image.src} alt={s.image.alt} loading="lazy"/><HomePhotoCredit image={s.image}/></>}<p>{s.detail}</p></div></section>;
 case 'brands':return <section key={s.id} className="mediaBrandsGateway" id={s.id}><div><Heading s={s}/><Actions actions={s.actions}/></div><div className="mediaBrandMarks" aria-label="Featured in the Brands channel">{s.items.map(i=>i.image.src&&<div className="mediaBrandMark" key={i.id}><img src={i.image.src} alt={i.image.alt||i.title} loading="lazy"/><HomePhotoCredit image={i.image}/></div>)}</div></section>;
 case 'charter':return <section key={s.id} className="mediaEditorial" id={s.id}><div><Heading s={s}/><span>{s.detail}</span></div><div className="mediaPrinciples">{s.items.map(i=><details key={i.id}><summary>{i.title}</summary><p>{i.text}</p></details>)}</div></section>;
 case 'footer':return <footer key={s.id}>{s.image.src&&<a className="brand" href="#top" aria-label="TNGO TV home"><img src={s.image.src} alt={s.image.alt}/><span>TV</span></a>}<div><HomePhotoCredit image={s.image}/><p>{s.title}</p><p className="mediaFooterMission">{s.text}</p><Actions actions={s.actions}/></div>{socialProfiles.length>0&&<nav className="officialSocials" aria-label="Official TNGO social profiles">{socialProfiles.map(p=><a key={p.provider} href={p.profileUrl}>{p.label}</a>)}</nav>}<span>{s.detail}</span></footer>;
 default:return null;
 }
 })}</main>;
}
