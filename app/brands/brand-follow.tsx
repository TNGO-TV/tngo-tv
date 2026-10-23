"use client";
import {useEffect,useState} from "react";
export function BrandFollow({slug}:{slug:string}){
  const [following,setFollowing]=useState(false),[pending,setPending]=useState(false),[failed,setFailed]=useState(false);
  const endpoint=`/api/account/brands/${encodeURIComponent(slug)}/follow`;
  useEffect(()=>{const controller=new AbortController();void fetch(endpoint,{signal:controller.signal,cache:"no-store"}).then(async r=>{const data=await r.json() as {following?:boolean};if(r.ok&&!controller.signal.aborted)setFollowing(data.following===true);}).catch(()=>{});return()=>controller.abort();},[endpoint]);
  async function follow(){setPending(true);setFailed(false);try{
    const response=await fetch(endpoint,{method:following?"DELETE":"PUT",headers:{"content-type":"application/json"},body:"{}",credentials:"same-origin"});
    if(response.status===401){window.location.assign(`/sign-in?return_to=${encodeURIComponent("/brands/"+slug)}`);return;}
    if(!response.ok)throw new Error("FOLLOW_FAILED");
    const data=await response.json() as {following?:boolean};setFollowing(data.following===true);
  }catch{setFailed(true);}finally{setPending(false);}}
  return <button className="channelButton" aria-pressed={following} disabled={pending} onClick={()=>void follow()} data-tv-focus="">{failed?"Retry":following?"Following":"Follow"}</button>;
}
