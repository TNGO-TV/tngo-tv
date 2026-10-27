'use client';
import Link from 'next/link';
import { useSignUp } from '@clerk/react/legacy';
import { useClerk,useUser } from '@clerk/react';
import { useState,type FormEvent } from 'react';
import { safeAccountReturnTo } from '../../lib/auth/customer';
/** Clerk owns passwords and email verification; invitation roles never enter Clerk client metadata. */
export function InvitationSignUp({returnTo}:{returnTo:string}){
 const {isLoaded,signUp}=useSignUp(),{setActive}=useClerk(),{isSignedIn}=useUser();
 const [busy,setBusy]=useState(false),[verify,setVerify]=useState(false),[error,setError]=useState('');
 const destination=safeAccountReturnTo(returnTo);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!isLoaded||!signUp||busy)return;
  setBusy(true);setError('');const fields=new FormData(event.currentTarget);
  try{
   if(verify){
    const result=await signUp.attemptEmailAddressVerification({code:String(fields.get('code')??'')});
    if(result.status!=='complete'||!result.createdSessionId)throw Error('Complete your account details.');
    await setActive({session:result.createdSessionId});sessionStorage.setItem('tngo_signup_completed','1');window.location.assign(destination);
   }else{
    const password=String(fields.get('password')??'');
    if(password!==fields.get('confirm'))throw Error('Passwords must match.');
    await signUp.create({emailAddress:String(fields.get('email')??''),password,legalAccepted:true});
    await signUp.prepareEmailAddressVerification({strategy:'email_code'});setVerify(true);
   }
  }catch{setError(verify?'Check your verification code.':'Check your account details.');}finally{setBusy(false);}
 }
 if(isSignedIn)return <a data-tv-focus="" className="invitationButton" href={destination}>Continue</a>;
 return <form className="invitationForm" onSubmit={submit}>
 {verify?<label>Verification code<input data-tv-focus="" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required/></label>:<>
 <label>Email address<input data-tv-focus="" type="email" name="email" autoComplete="email" maxLength={254} required/></label>
 <label>Password<input data-tv-focus="" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={256} required/></label>
 <label>Confirm password<input data-tv-focus="" name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={256} required/></label>
 <label className="invitationAgreement"><input data-tv-focus="" name="terms" type="checkbox" required/><span>I agree to the <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy Policy</Link>.</span></label>
 <div id="clerk-captcha"/>
 </>}
 <div className="invitationActions"><button data-tv-focus="" disabled={!isLoaded||busy}>{busy?'Saving…':verify?'Verify email':'Create account'}</button><a data-tv-focus="" className="invitationButton invitationOutline" href={`/sign-in?return_to=${encodeURIComponent(destination)}`}>Sign in</a></div>
 {error&&<p role="alert">{error}</p>}
 </form>;
}
