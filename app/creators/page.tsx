import Link from "next/link";
import type {Metadata} from "next";
import {CREATOR_SIGN_UP_PATH} from "../../lib/domain/creator-signup";
import {getCreatorHomeRows,type CreatorHomeRows} from "../../lib/server/creator-home";
import {AgeGateBoundary} from "../age-gate";
import {SiteHeader} from "../site-header";
import {CreatorBottomNav} from "./creator-bottom-nav";
import "../public-frame.css";
import "./creators.css";
export const metadata:Metadata={alternates:{canonical:"/creators"},title:"Creators | TNGO TV"};
export const dynamic="force-dynamic";
export default async function CreatorsPage(){
  let rows:CreatorHomeRows={films:[],stories:[],flares:[]};
  try{rows=await getCreatorHomeRows();}catch{/* The branded slots remain visible. */}
  const formats=[{label:"Films",kind:"film",items:rows.films},{label:"Stories",kind:"story",items:rows.stories},{label:"Flares",kind:"flare",items:rows.flares}];
  return <><AgeGateBoundary/><SiteHeader/><main className="creatorHome creatorBetaHome">
    <div className="creatorBetaHero" aria-label="Creator media"><img src="/branding/tngo-icon.png" alt=""/></div>
    <h1>Create</h1><a className="creatorPrimary" href={CREATOR_SIGN_UP_PATH}>Get started</a>
    <div className="creatorBetaTools"><Link href="/creators/onboarding?step=channel"><h2>Your channel</h2></Link><a href="/brand-studio"><h2>Creator Studio</h2></a><Link href="/creators/onboarding?step=payouts"><h2>Payouts</h2></Link></div>
    <div className="creatorBetaFormats">{formats.map(format=>{const item=format.items[0];return <section key={format.kind}><h2>{format.label}</h2>{item?<a href={item.href} className={`creatorBetaSlot creatorBetaSlot--${format.kind}`}><img className={item.image?undefined:"creatorBetaEmptyMark"} src={item.image||"/branding/tngo-icon.png"} alt={item.image?(item.alt||item.title):""}/></a>:<div className={`creatorBetaSlot creatorBetaSlot--${format.kind}`} aria-label={format.label}><img className="creatorBetaEmptyMark" src="/branding/tngo-icon.png" alt=""/></div>}</section>;})}</div>
    <a className="creatorPrimary" href={CREATOR_SIGN_UP_PATH}>Get started</a>
  </main><CreatorBottomNav/></>;
}
