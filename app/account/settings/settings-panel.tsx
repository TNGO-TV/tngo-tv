'use client';
import {accountSubjectScope} from '../../../lib/domain/account-scope';
import {useClerk,useUser} from '@clerk/react';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import '../../beta/beta.css';
import './settings.css';
type Preferences={scope:string;privacy:string;comments:string;notifications:Record<string,boolean>;blocks:{id:string;name:string}[]};
type Profile={name:string;bio:string};
type Snapshot={userId:string;preferences:Preferences;saved:Preferences;profile:Profile|null;bio:string;savedBio:string;socialAvailable:boolean};
type Operation={userId:string;id:string};
const notificationLabels=[['follow','Follows'],['comment','Comments'],['reply','Replies'],['hit','Hits'],['flip','Flips'],['email','Email notifications'],['upload','Upload published'],['course','Course receipt']] as const;
function Choices({label,value,options,onChange,disabled=false}:{label:string;value:string;options:readonly (readonly [string,string])[];onChange?:(value:string)=>void;disabled?:boolean}){
 return <fieldset className="settingsChoice" disabled={disabled}><legend>{label}</legend><div>{options.map(([key,text])=><button data-tv-focus="" type="button" aria-pressed={value===key} key={key} onClick={()=>onChange?.(key)}>{text}</button>)}</div></fieldset>;
}
export function SettingsPanel(){
 const {user,isLoaded,isSignedIn}=useUser(),{openUserProfile,signOut}=useClerk();
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[notice,setNotice]=useState<{userId:string;text:string}|null>(null),[operation,setOperation]=useState<Operation|null>(null),[confirmation,setConfirmation]=useState<{userId:string;value:string}|null>(null),[showBlocks,setShowBlocks]=useState(false),[refresh,setRefresh]=useState(0);
 const deletionDialog=useRef<HTMLDialogElement>(null),userId=user?.id??'',current=snapshot?.userId===userId?snapshot:null,data=current?.preferences??null,busy=operation?.userId===userId,confirm=confirmation?.userId===userId?confirmation.value:'';
 useEffect(()=>{
  if(!isSignedIn||!userId)return;
  const controller=new AbortController(),dialog=deletionDialog.current;
  const preferences=fetch('/api/account/preferences',{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('Settings unavailable.');return response.json() as Promise<Preferences>;});
  const profile=fetch('/api/social/me',{cache:'no-store',signal:controller.signal}).then(async response=>{if(!response.ok)throw Error('Profile unavailable.');return response.json() as Promise<{profile:Profile|null}>;});
  void Promise.allSettled([preferences,profile]).then(async ([prefs,social])=>{
   if(controller.signal.aborted)return;
   if(prefs.status==='rejected'){setNotice({userId,text:'Settings unavailable.'});return;}
   if(prefs.value.scope!==await accountSubjectScope(`clerk:${userId}`)){setNotice({userId,text:'Reload your account.'});return;}
   if(controller.signal.aborted)return;
   const account=social.status==='fulfilled'?social.value.profile:null,bio=account?.bio??'';
   setSnapshot({userId,preferences:prefs.value,saved:prefs.value,profile:account,bio,savedBio:bio,socialAvailable:social.status==='fulfilled'});
  }).catch(()=>{if(!controller.signal.aborted)setNotice({userId,text:'Settings unavailable.'});});
  return()=>{controller.abort();dialog?.close();};
 },[isSignedIn,userId,refresh]);
 function preferences(change:(value:Preferences)=>Preferences){setSnapshot(value=>value?.userId===userId?{...value,preferences:change(value.preferences)}:value);}
 function manageProfile(){try{openUserProfile();}catch{setNotice({userId,text:'Profile settings unavailable.'});}}
 function begin(){const token={userId,id:crypto.randomUUID()};setOperation(token);setNotice(null);return token;}
 function finish(token:Operation){setOperation(value=>value===token?null:value);}
 function headers(){return {'content-type':'application/json','x-tngo-account-scope':data?.scope??''};}
 async function save(event:FormEvent){
  event.preventDefault();if(!current||!data||busy)return;const token=begin();
  try{
   const response=await fetch('/api/account/preferences',{method:'PATCH',headers:headers(),body:JSON.stringify(data)});if(!response.ok)throw Error(response.status===409?'Reload your account.':'Settings unavailable.');
   let profile=current.profile;
   const name=user?.fullName??user?.username??profile?.name??'';
   if(current.socialAvailable&&(current.bio!==current.savedBio||(profile&&name!==profile.name))){
    if(!name.trim())throw Error('Add your name first.');
    const saved=await fetch('/api/account/profile',{method:'POST',headers:headers(),body:JSON.stringify({name,bio:current.bio})});if(!saved.ok)throw Error('Profile update unavailable.');profile=(await saved.json() as {profile:Profile}).profile;
   }
   setSnapshot(value=>value?.userId===token.userId?{...value,saved:data,savedBio:current.bio,profile}:value);setNotice({userId:token.userId,text:'Changes saved.'});
  }catch(error){setNotice({userId:token.userId,text:error instanceof Error?error.message:'Settings unavailable.'});}finally{finish(token);}
 }
 async function unblock(id:string){if(!data||busy)return;const token=begin();try{
  const response=await fetch('/api/account/preferences',{method:'PATCH',headers:headers(),body:JSON.stringify({unblock:id})});if(!response.ok)throw Error('Update unavailable.');
  setSnapshot(value=>value?.userId===token.userId?{...value,preferences:{...value.preferences,blocks:value.preferences.blocks.filter(block=>block.id!==id)},saved:{...value.saved,blocks:value.saved.blocks.filter(block=>block.id!==id)}}:value);
 }catch{setNotice({userId:token.userId,text:'Update unavailable.'});}finally{finish(token);}}
 async function remove(event:FormEvent){event.preventDefault();if(!data||confirm!=='DELETE'||busy)return;const token=begin();try{
  const response=await fetch('/api/account/delete',{method:'POST',headers:headers(),body:JSON.stringify({confirm})});if(!response.ok)throw Error(response.status===409?'Reload your account.':'Account deletion unavailable.');const result=await response.json() as {deleted?:boolean};
  if(result.deleted){try{await signOut({redirectUrl:'/request-access'});}catch{window.location.assign('/request-access');}}else setNotice({userId:token.userId,text:'Account disabled. Deletion pending.'});
 }catch(error){setNotice({userId:token.userId,text:error instanceof Error?error.message:'Account deletion unavailable.'});}finally{finish(token);}}
 if(!isLoaded)return <p role="status">Loading settings…</p>;
 if(!isSignedIn)return <a href="/sign-in?return_to=%2Faccount%2Fsettings">Sign in</a>;
 return <>
  <form className="accountSettingsForm" onSubmit={save}>
   <fieldset className="settingsColumns" disabled={busy}>
    <section className="settingsSection ph-mask" aria-labelledby="settings-account"><h2 id="settings-account">Account</h2>
     <div className="settingsIdentity"><span className="betaIcon" style={{maskImage:'url(/branding/foundations/account.png)'}} aria-hidden="true"/><div><strong>{user.fullName??user.username??'TNGO member'}</strong><span>{user.primaryEmailAddress?.emailAddress}</span></div></div>
     <button data-tv-focus="" type="button" className="settingsSecondary" onClick={manageProfile}>Upload photo</button>
     {(['Name','Username','Email'] as const).map(label=><label className="settingsField" key={label}>{label}<button data-tv-focus="" className="settingsProviderField" type="button" onClick={manageProfile}>{label==='Name'?user.fullName??label:label==='Username'?user.username??label:user.primaryEmailAddress?.emailAddress??label}</button></label>)}
     <label className="settingsField">Bio<textarea data-tv-focus="" rows={2} maxLength={500} value={current?.bio??''} disabled={!current?.socialAvailable} onChange={event=>setSnapshot(value=>value?.userId===userId?{...value,bio:event.target.value}:value)}/></label>
     <button data-tv-focus="" type="button" className="settingsSecondary" onClick={manageProfile}>Change password</button>
     <h3>Two-step sign-in</h3><label className="settingsField">Authenticator<input readOnly value={user.totpEnabled?'Enabled':'Not enabled'}/></label>
     <button data-tv-focus="" type="button" className="settingsSecondary" onClick={manageProfile}>{user.totpEnabled?'Manage two-step sign-in':'Enable two-step sign-in'}</button>
     <button data-tv-focus="" type="button" className="settingsOutline" disabled={!data} onClick={()=>{setConfirmation({userId,value:''});deletionDialog.current?.showModal();}}>Delete account</button>
    </section>
    <section className="settingsSection" aria-labelledby="settings-privacy"><h2 id="settings-privacy">Privacy</h2>
     <Choices label="Profile" value={data?.privacy??''} options={[["public","Public"],["private","Private"]]} disabled={!data} onChange={privacy=>preferences(value=>({...value,privacy}))}/>{data?.privacy==='followers'&&<span>Followers</span>}
     <Choices label="Comments" value={data?.comments??''} options={[["everyone","Everyone"],["followers","Followers"]]} disabled={!data} onChange={comments=>preferences(value=>({...value,comments}))}/>
     <Choices label="Messages" value="everyone" options={[["everyone","Everyone"],["following","Following"]]} disabled/>
     <button data-tv-focus="" type="button" className="settingsSecondary" disabled={!data} aria-expanded={showBlocks} onClick={()=>setShowBlocks(value=>!value)}>Blocked accounts</button>
     {showBlocks&&<div className="settingsBlocks">{data?.blocks.map(account=><article key={account.id}><span>{account.name}</span><button data-tv-focus="" type="button" disabled={busy} onClick={()=>void unblock(account.id)}>Unblock</button></article>)}</div>}
     <a data-tv-focus="" className="settingsSecondary" href="/api/account/export">Download data</a>
    </section>
    <section className="settingsSection" aria-labelledby="settings-notifications"><h2 id="settings-notifications">Notifications</h2>
     {notificationLabels.map(([key,label])=><Choices key={key} label={label} value={data?String(data.notifications[key]===true):''} options={[["true","On"],["false","Off"]]} disabled={!data} onChange={enabled=>preferences(value=>({...value,notifications:{...value.notifications,[key]:enabled==='true'}}))}/>)}
     <Choices label="Messages" value="true" options={[["true","On"],["false","Off"]]} disabled/>
    </section>
   </fieldset>
   {notice?.userId===userId&&<p role="status">{notice.text}</p>}
   {!data&&<button type="button" className="settingsSecondary" onClick={()=>setRefresh(value=>value+1)}>Retry</button>}
   <div className="settingsActions"><button data-tv-focus="" type="button" className="settingsSecondary" disabled={!current||busy} onClick={()=>setSnapshot(value=>value?.userId===userId?{...value,preferences:value.saved,bio:value.savedBio}:value)}>Cancel</button><button data-tv-focus="" disabled={!data||busy}>Save changes</button><button data-tv-focus="" type="button" className="settingsOutline" onClick={()=>void signOut({redirectUrl:'/sign-in'}).catch(()=>setNotice({userId,text:'Sign out unavailable.'}))}>Sign out</button></div>
  </form>
  <dialog ref={deletionDialog} className="settingsDelete" aria-labelledby="delete-account-heading"><form onSubmit={remove}><h2 id="delete-account-heading">Delete account</h2><label className="settingsField">Type DELETE<input data-tv-focus="" autoComplete="off" value={confirm} onChange={event=>setConfirmation({userId,value:event.target.value})} maxLength={6}/></label><div className="settingsActions"><button data-tv-focus="" disabled={busy||confirm!=='DELETE'||!data}>Delete account</button><button data-tv-focus="" type="button" onClick={()=>deletionDialog.current?.close()}>Cancel</button></div>{notice?.userId===userId&&<p role="status">{notice.text}</p>}</form></dialog>
 </>;
}
