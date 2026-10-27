'use client';
import { useEffect,useState,type FormEvent } from 'react';
import { FunnelCard } from './funnel-card';
import { BulkInvites } from './bulk-invites';
import { betaRoles,betaRoleLabels,type BetaRole } from '../../../lib/domain/beta';
type Invite={id:string;email:string;role:BetaRole;brand:string|null;status:string;expiresAt:string};
type Data={invites:Invite[];brands:{id:string;name:string}[];waitlist:{id:string;email:string;role:BetaRole;notifiedAt:string|null}[];mailAvailable:boolean};
export function BetaAdmin(){
 const [data,setData]=useState<Data|null>(null),[role,setRole]=useState<BetaRole>('viewer'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[link,setLink]=useState('');
 async function load(){const response=await fetch('/api/studio/beta',{cache:'no-store'});if(!response.ok)throw Error('Access unavailable.');setData(await response.json() as Data);}
 useEffect(()=>{const controller=new AbortController();void fetch('/api/studio/beta',{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('Access unavailable.');setData(await response.json() as Data);}).catch(reason=>{if(!controller.signal.aborted)setMessage(reason.message);});return ()=>controller.abort();},[]);
 async function action(payload:Record<string,unknown>){
  const response=await fetch('/api/studio/beta',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}),result=await response.json() as {message?:string;next:string;sent?:boolean;acceptanceLink?:string};
  if(!response.ok)throw Error(result.message??'Please try again.');
  if(result.acceptanceLink)setLink(result.acceptanceLink);
  if(result.sent===false)setMessage('Email delivery unavailable.');
 }
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;setBusy(true);setMessage('');setLink('');
  const fields=new FormData(event.currentTarget),emails=String(fields.get('emails')??'').split(/[\s,;]+/).filter(Boolean);
  if(emails.length>25){setMessage('Add up to 25 emails.');setBusy(false);return;}
  try{for(const email of [...new Set(emails.map(value=>value.toLowerCase()))])await action({action:'send',email,role,brand:fields.get('brand')});await load();}
  catch(reason){setMessage(reason instanceof Error?reason.message:'Please try again.');}finally{setBusy(false);}
 }
 async function change(actionName:string,id:string){setBusy(true);setMessage('');setLink('');try{await action({action:actionName,id});await load();}catch(reason){setMessage(reason instanceof Error?reason.message:'Please try again.');}finally{setBusy(false);}}
 return <><FunnelCard/><a href="/studio/beta/feedback">Feedback</a><BulkInvites/><form className="betaForm" onSubmit={submit}><label>Email addresses<textarea name="emails" rows={3} maxLength={6400} required/></label><label>Role<select value={role} onChange={event=>setRole(event.target.value as BetaRole)}>{betaRoles.map(value=><option key={value} value={value}>{betaRoleLabels[value]}</option>)}</select></label>{role==='brand'&&<label>Brand<select name="brand" required><option value="">Choose a brand</option>{data?.brands.map(brand=><option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>}<button disabled={busy||!data}>{busy?'Saving…':'Send invitations'}</button></form>
 {message&&<p role="status">{message}</p>}{link&&<div className="betaDelivery"><label>Invitation link<input aria-label="Invitation link" value={link} readOnly onFocus={event=>event.target.select()}/></label></div>}
 <h2>Invitations</h2><div className="betaList">{data?.invites.map(invite=><article key={invite.id}><div><strong>{invite.email}</strong><small>{betaRoleLabels[invite.role]}{invite.brand?` · ${invite.brand}`:''}</small><small>{invite.status} · {new Date(invite.expiresAt).toLocaleDateString()}</small></div><div className="betaActions">{['invited','expired','failed'].includes(invite.status)&&<button disabled={busy} onClick={()=>void change('resend',invite.id)}>Resend</button>}{invite.status==='invited'&&<button disabled={busy} onClick={()=>void change('revoke',invite.id)}>Revoke</button>}</div></article>)}</div>
 <h2>Access requests</h2><div className="betaList">{data?.waitlist.map(request=><article key={request.id}><strong>{request.email}</strong><span>{betaRoleLabels[request.role]}</span><small>{request.notifiedAt?'Owner notified':'Owner notification pending'}</small></article>)}</div></>;
}
