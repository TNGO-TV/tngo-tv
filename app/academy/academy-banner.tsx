"use client";
import { useEffect,useState } from "react";
type Banner={headline:string;altText:string;destination:string;imageUrl:string};
export function AcademyBanner({slot,feature=false}:{slot:string;feature?:boolean}){
 const [banner,setBanner]=useState<Banner|null>(null);
 useEffect(()=>{const abort=new AbortController();void fetch(`/api/academy/banners/${encodeURIComponent(slot)}`,{signal:abort.signal,cache:'no-store'}).then(r=>r.ok?r.json() as Promise<{banner:Banner|null}>:null).then(data=>{if(!abort.signal.aborted)setBanner(data?.banner??null);}).catch(()=>{});return()=>abort.abort();},[slot]);
 if(!banner)return null;
 const content=<><img src={banner.imageUrl} alt={banner.altText}/><span>{banner.headline}</span></>;
 return <aside className={`academyBannerSlot ${feature?'isFeature':''}`} aria-label={feature?'Academy feature banner':'Academy advertising placement'}>{banner.destination?<a href={banner.destination} rel="sponsored noopener">{content}</a>:<div>{content}</div>}<small className="academyBannerDisclosure">Sponsored / promotional content</small></aside>;
}
