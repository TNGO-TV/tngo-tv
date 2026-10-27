'use client';
import { useState } from 'react';
export function AcceptClient(){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function accept(){setBusy(true);setError('');try{
  const response=await fetch('/api/beta/accept',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),result=await response.json() as {message?:string;next:string;sent?:boolean;acceptanceLink?:string};
  if(!response.ok)throw Error(result.message??'This invitation is unavailable.');
  if(!['/brand-studio','/creators/onboarding','/academy/teach/onboarding','/social/onboarding'].includes(result.next))throw Error('Please try again.');
  window.location.assign(result.next);
 }catch(reason){setError(reason instanceof Error?reason.message:'Please try again.');}finally{setBusy(false);}}
 return <><button type="button" disabled={busy} onClick={()=>void accept()}>{busy?'Opening…':'Continue'}</button>{error&&<p role="alert">{error}</p>}<p><a href="/sign-in?return_to=%2Fbeta%2Faccept">Sign in</a></p></>;
}
