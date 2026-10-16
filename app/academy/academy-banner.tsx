"use client";
import { useEffect,useState } from "react";
type Banner={headline:string;altText:string;destination:string;imageUrl:string};
export function AcademyBanner({slot,feature=false}:{slot:string;feature?:boolean}){
 const [state,setState]=useState<{slot:string;banner:Banner|null;phase:'loading'|'ready'|'empty'|'error'}>({slot,banner:null,phase:'loading'});
 useEffect(()=>{const abort=new AbortController();void fetch(`/api/academy/banners/${encodeURIComponent(slot)}`,{signal:abort.signal,cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('Banner unavailable');return r.json() as Promise<{banner:Banner|null}>;}).then(data=>{if(!abort.signal.aborted)setState({slot,banner:data.banner,phase:data.banner?'ready':'empty'});}).catch(()=>{if(!abort.signal.aborted)setState({slot,banner:null,phase:'error'});});return()=>abort.abort();},[slot]);
 const current=state.slot===slot?state:null;const banner=current?.banner;const phase=current?.phase??'loading';
 const content=banner?<><img src={banner.imageUrl} alt={banner.altText}/><span>{banner.headline}</span></>:<p role="status">{phase==='loading'?'Loading content…':phase==='error'?'Content is unavailable.':feature?'No featured content is published.':'No promotion is published.'}</p>;
 return <aside className={`academyBannerSlot ${feature?'isFeature':''}`} aria-label={feature?'Academy feature banner':'Academy advertising placement'}>{banner?.destination?<a href={banner.destination} rel="sponsored noopener">{content}</a>:<div>{content}</div>}{banner&&<small className="academyBannerDisclosure">Sponsored / promotional content</small>}</aside>;
}
