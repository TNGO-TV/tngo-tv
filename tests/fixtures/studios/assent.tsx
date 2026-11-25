import {useRef, useState} from 'react';
import CreatorAgreementAcceptance from '../../../app/brand-studio/creator-agreement-acceptance';
import RightsEditor from '../../../app/brand-studio/brand-media-rights-editor';
import type {CreatorAssentRequest,CreatorPresentation} from '../../../lib/domain/studio-creator-assent';
const initial:CreatorPresentation={presentationId:'fixture-presentation',accountUserId:'clerk:fixture_one',entityType:'channel',entityId:'channel_fixture',templateVersion:'fixture-template-1',published:true,documents:([['creators','Creator Agreement'],['terms','Terms of Use'],['community','Community Guidelines']] as const).map(([documentKey,title],index)=>({documentKey,title,version:'fixture-1',sha256:String(index+1).repeat(64),action:'assent'}))};
export function AssentFixture(){
 const [presentation,setPresentation]=useState(initial);const [mode,setMode]=useState('normal');const [requests,setRequests]=useState<CreatorAssentRequest[]>([]);const pending=useRef<(()=>void)|null>(null);const failed=useRef(false);
 const submit=async(request:CreatorAssentRequest)=>{
  setRequests(current=>[...current,request]);
  const receipt={presentationId:request.presentationId,accountUserId:presentation.accountUserId,entityType:request.entityType,entityId:request.entityId,templateVersion:request.templateVersion,representedParty:request.representedParty,receipts:request.items.map((item,index)=>({id:'fixture_receipt_'+index,documentKey:item.documentKey,version:item.version,sha256:item.sha256,action:item.action,recordedAt:'2026-09-21T12:00:00.000Z'}))};
  if(mode==='fail_once'&&!failed.current){failed.current=true;return Response.json({},{status:503});}
  if(mode==='conflict')return Response.json({},{status:409});
  if(mode==='invalid')return Response.json({...receipt,accountUserId:'clerk:wrong_actor'});
  if(mode==='hold')await new Promise<void>(resolve=>{pending.current=resolve;});
  return Response.json(receipt,{status:201});
 };
 return <><label>Fixture response<select value={mode} onChange={e=>{setMode(e.target.value);failed.current=false;}}><option>normal</option><option>fail_once</option><option>invalid</option><option>conflict</option><option>hold</option></select></label><button onClick={()=>setPresentation({...presentation,documents:presentation.documents.map(d=>d.documentKey==='creators'?{...d,sha256:'d'.repeat(64)}:d)})}>Change fixture document hash</button><button onClick={()=>setPresentation({...presentation,accountUserId:'clerk:fixture_two'})}>Change fixture account</button><button onClick={()=>setPresentation({...presentation,published:false})}>Unpublish fixture bundle</button><button onClick={()=>pending.current?.()}>Resolve fixture request</button><output data-testid="assent-requests">{JSON.stringify(requests)}</output><CreatorAgreementAcceptance presentation={presentation} submit={submit}/></>;
}
export function RightsFixture(){const [revision,setRevision]=useState(1);const [uploadId,setUploadId]=useState('upload_ui_a');return <><button onClick={()=>setRevision(n=>n+1)}>Advance fixture asset revision</button><button onClick={()=>setUploadId('upload_ui_b')}>Replace fixture asset</button><RightsEditor media={{uploadId,rightsOwner:revision===1?'Original fixture owner':'Updated fixture owner',rightsConfirmed:true,musicRightsStatus:'none',publicReleaseConfirmed:false,rightsDeclarationVersion:revision}} disclosure="Fixture private asset" onComplete={async()=>{throw Error('Fixture refresh failure');}}/></>;}
