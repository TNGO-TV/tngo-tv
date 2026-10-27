'use client';
import { useState, type FormEvent } from 'react';
import { betaRoles,betaRoleLabels } from '../../lib/domain/beta';
export function AccessForm() {
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[received,setReceived]=useState(false);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy(true);setMessage('');
  const fields=new FormData(event.currentTarget);
  try {
   const response=await fetch('/api/beta/waitlist',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:fields.get('email'),role:fields.get('role')})});
   const result=await response.json() as {message?:string;next:string;sent?:boolean;acceptanceLink?:string};if(!response.ok)throw Error(result.message??'Please try again.');
   setReceived(true);
  }catch(error){setMessage(error instanceof Error?error.message:'Please try again.');}finally{setBusy(false);}
 }
 if(received)return <p role="status">Access requested.</p>;
 return <form className="betaForm" onSubmit={submit}><label>Email address<input data-tv-focus="" type="email" name="email" autoComplete="email" maxLength={254} required/></label><label>Role<select data-tv-focus="" name="role">{betaRoles.map(role=><option key={role} value={role}>{betaRoleLabels[role]}</option>)}</select></label><button data-tv-focus="" disabled={busy}>{busy?'Sending…':'Request access'}</button>{message&&<p role="alert">{message}</p>}</form>;
}
