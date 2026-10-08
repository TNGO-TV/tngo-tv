"use client";
import { retainOriginal } from "../../lib/client/original-upload-pipeline";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { CourseVideo } from "../academy/course-video";

type Inspection = {uploadId:string;assetId:string;mediaVersion:number;checkedAt:string;state:string;providerState?:string;recordedFailure?:string|null;recoverable?:boolean;uploadExpiry?:string|null;providerReference:string|null;code?:string;message:string};
type Screening = {status:string;revision:number;mediaVersion:number;provider:string;jobId:string;providerReference:string;attempts:number;maxAttempts:number;nextAttemptAt:string;findings:Array<{code:string;detail:string}>;lastError:string|null;decision:string|null};
type MediaRow = { rightsOwner:string;musicRights:string; screening?:Screening|null; id:string; purpose:string; lessonId:string|null; filename:string; byteSize:number; status:string; version:number; reviewNotes:string|null; uploadUrl?:string; processingFromOriginal?:boolean };
type Lesson = { id:string; title:string; lessonType:string; version:number };
async function request(path:string, body?:Record<string,unknown>) {
  const response=await fetch(path,{method:body ? "POST":"GET",cache:"no-store",headers:body ? {"content-type":"application/json"}:undefined,body:body ? JSON.stringify(body):undefined});
  const data=await response.json() as { message?:string; uploads:MediaRow[]; upload:MediaRow; manifestUrl:string; inspection?:Inspection };
  if(!response.ok) throw new Error(data.message || "The media request could not be completed.");
  return data;
}
export function CourseMediaPanel({ course,lessons,isOwner,onChanged }: {course:{id:string;title:string;version:number;status:string;role:string};lessons:Lesson[];isOwner:boolean;onChanged:()=>Promise<void>}) {
  const [rows,setRows]=useState<MediaRow[]>([]);
  const [error,setError]=useState("");
  const [inspection,setInspection]=useState<Inspection|null>(null);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [preview,setPreview]=useState<{url:string;title:string}|null>(null);
  const [target,setTarget]=useState("trailer");
  const upload=useRef<{abort:()=>Promise<void>}|null>(null);
  const alive=useRef(true);
  const retry=useRef<{key:string;fingerprint:string}|null>(null);
  const base=`/api/academy-studio/courses/${encodeURIComponent(course.id)}/media`;
  const editable=["owner","brand_admin","brand_editor"].includes(course.role);
  const load=useCallback(async()=>{const data=await request(base);if(alive.current)setRows(data.uploads);},[base]);
  useEffect(()=>{alive.current=true;void load().catch(()=>{if(alive.current)setError("Course uploads could not be loaded.");});return()=>{alive.current=false;void upload.current?.abort();};},[load]);
  async function start(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();const form=new FormData(event.currentTarget);const file=form.get("video");
    if(!(file instanceof File)||!file.size)return;
    setBusy(true);setError("");setNotice("");setProgress(0);
    const body={purpose:target === "trailer" ? "trailer":"lesson",lessonId:target === "trailer" ? null:target,filename:file.name,mimeType:file.type,byteSize:file.size,rightsOwner:form.get("rightsOwner"),musicRights:form.get("musicRights"),rightsConfirmed:form.get("rightsConfirmed")==="on",expectedCourseVersion:course.version};
    const fingerprint=JSON.stringify({...body,lastModified:file.lastModified});
    if(retry.current?.fingerprint!==fingerprint)retry.current={key:crypto.randomUUID(),fingerprint};
    try {
      const controller = new AbortController();
      upload.current = {abort:async()=>{controller.abort();}};
      const retained=await retainOriginal(file,{kind:"course",id:course.id},{storage:sessionStorage,signal:controller.signal,
        onProgress:value=>{if(alive.current){setProgress(Math.round(value.percent));setNotice(value.message);}}});
      if(!alive.current)return;
      const result=await request(base,{...body,...retained,idempotencyKey:retry.current.key}) as {upload:MediaRow};
      if(!alive.current)return;
      if(!result.upload.processingFromOriginal) {
      if(!result.upload.uploadUrl)throw new Error("This request is already recorded. Check its status below; do not start another upload while provisioning is unresolved.");
      const {Upload}=await import("tus-js-client");
      if(!alive.current)return;
      await new Promise<void>((resolve,reject)=>{
        const transfer=new Upload(file,{uploadUrl:result.upload.uploadUrl,chunkSize:52_428_800,retryDelays:[0,3000,5000,10000],storeFingerprintForResuming:false,
          onProgress:(sent,total)=>{if(alive.current)setProgress(Math.round(sent/total*100));},onError:()=>reject(new Error("The transfer was interrupted. Keep this page open and retry with the same file.")),onSuccess:()=>resolve()});
        upload.current=transfer;transfer.start();
      });
      }
      if(!alive.current)return;
      await request(`${base}/${encodeURIComponent(result.upload.id)}`,{action:"refresh"});
      setNotice("Original retained and verified. Check processing below; publication still requires review.");
      await load();
    }catch(reason){if(alive.current){setError(reason instanceof Error?reason.message:"Upload failed.");await load().catch(()=>{});}}
    finally{if(alive.current)setBusy(false);}
  }
  async function action(row:MediaRow,kind:string,notes="") {
    setBusy(true);setError("");setNotice("");
    try {
      const result=await request(`${base}/${encodeURIComponent(row.id)}`,{action:kind,notes,reviewConfirmed:true,manualContentReviewConfirmed:true,expectedScreeningRevision:row.screening?.revision,expectedVersion:row.version,expectedCourseVersion:course.version,expectedLessonVersion:lessons.find((lesson)=>lesson.id===row.lessonId)?.version});
      if(!alive.current)return;
      if(kind==="inspect" && result.inspection)setInspection(result.inspection);
      else if(kind==="preview")setPreview({url:result.manifestUrl,title:row.filename});
      else {setNotice(kind==="attach"?"Approved video attached to the draft. Submit the course when it is ready.":"Media status updated.");await load();if(kind==="attach")await onChanged();}
    }catch(reason){if(alive.current)setError(reason instanceof Error?reason.message:"Action failed.");}
    finally{if(alive.current)setBusy(false);}
  }
  return <section className="csPanel csForm"><header><div><p>PRIVATE COURSE MEDIA</p><h2>{course.title}</h2></div></header>
    <p>Upload limits: 5 active transfers and 20 videos per account per day; 5 submissions per destination per day. Reusing a transfer request does not create another file.</p>
    <p>Choose exactly where this video belongs. It remains private through processing and owner review.</p>
    {error&&<p role="alert" className="csAlert error">{error}</p>}{notice&&<p role="status" className="csAlert success">{notice}</p>}
    {editable&&course.status==="draft"&&<form onSubmit={start}><fieldset disabled={busy} style={{border:0,padding:0,display:"grid",gap:16}}>
      <label>Video destination<select value={target} onChange={(event)=>setTarget(event.target.value)}><option value="trailer">Course trailer — introduction to the whole course</option>{lessons.filter((lesson)=>lesson.lessonType==="video").map((lesson)=><option key={lesson.id} value={lesson.id}>Lesson: {lesson.title}</option>)}</select></label>
      <label>Video file<input name="video" type="file" accept="video/mp4,video/quicktime,video/webm,video/x-matroska" required/></label>
      <label>Video rights owner<input name="rightsOwner" maxLength={200} minLength={2} required/></label>
      <label>Music rights<select name="musicRights" required><option value="">Choose music rights</option><option value="none">No music</option><option value="owned">We own the music rights</option><option value="licensed">Music is licensed for this use</option></select></label>
      <label className="csCheck"><input type="checkbox" name="rightsConfirmed" required/>I have permission to upload and use this video in this course.</label>
      <button>Upload privately</button></fieldset></form>}
    {inspection && <section className="csPanel" aria-label="Upload connection check"><h3>Upload connection check</h3><p role="status">{inspection.message}</p><dl><dt>Reservation</dt><dd style={{overflowWrap:"anywhere",marginInlineStart:0}}>{inspection.uploadId}</dd>{inspection.recordedFailure && <><dt>Upload connection error</dt><dd>{inspection.recordedFailure}</dd></>}<dt>Provider processing</dt><dd>{inspection.providerState ?? "Unknown"}</dd><dt>Media version</dt><dd style={{overflowWrap:"anywhere",marginInlineStart:0}}>{inspection.mediaVersion}</dd><dt>Checked</dt><dd style={{overflowWrap:"anywhere",marginInlineStart:0}}>{new Date(inspection.checkedAt).toLocaleString()}</dd>{inspection.providerReference && <><dt>Provider video</dt><dd style={{overflowWrap:"anywhere",marginInlineStart:0}}>{inspection.providerReference}</dd></>}{inspection.code && <><dt>Connection result</dt><dd style={{overflowWrap:"anywhere",marginInlineStart:0}}>{inspection.code}</dd></>}</dl><p>This check does not upload, approve, attach or publish a video.</p>{inspection.recoverable && isOwner && <button disabled={busy} onClick={()=>{const row=rows.find(r=>r.id===inspection.uploadId);if(row)void action(row,"reconcile");}}>Recover existing video into quarantine</button>}</section>}
    {busy&&<p role="status">{progress>0?`Transfer ${progress}% — keep this page open.`:"Working…"}</p>}
    <h3>Processing & review</h3><button type="button" disabled={busy} onClick={()=>{setError("");void load().catch(()=>setError("Course uploads could not be loaded."));}}>Refresh list</button>
    {!rows.length&&<p>No course videos have been uploaded.</p>}
    {rows.map((row)=><UploadRow key={row.id} row={row} lesson={lessons.find((lesson)=>lesson.id===row.lessonId)?.title} busy={busy} editable={editable} isOwner={isOwner} draft={course.status==="draft"} action={action}/>)}
    {preview&&<section><h3>Private review: {preview.title}</h3><CourseVideo key={preview.url} manifestUrl={preview.url} title={preview.title}/><button type="button" onClick={()=>setPreview(null)}>Close preview</button></section>}
    <p className="csFootnote">Processing does not approve content. An owner must review the video before it can be attached. Course publication is a separate decision. Automated content screening is not yet connected.</p>
  </section>;
}
function UploadRow({row,lesson,busy,editable,isOwner,draft,action}:{row:MediaRow;lesson?:string;busy:boolean;editable:boolean;isOwner:boolean;draft:boolean;action:(row:MediaRow,kind:string,notes?:string)=>Promise<void>}) {
  const [notes,setNotes]=useState("");const [confirmed,setConfirmed]=useState(false);
  const label:Record<string,string>={provisioning:"Preparing upload — unresolved requests need owner investigation",uploading:"Uploading / processing",quarantined:"Quarantined — not approved",approved:"Approved for draft attachment",rejected:"Rejected",failed:"Processing failed"};
  return <article className="csPanel"><h3>{row.filename}</h3><p>{row.purpose==="trailer"?"Course trailer":`Lesson: ${lesson??"Unavailable lesson"}`}</p><p>{label[row.status]??row.status}</p>
    <p>Rights owner: {row.rightsOwner} · Music rights: {row.musicRights}</p>
    {row.reviewNotes&&<p>Owner decision: {row.reviewNotes}</p>}
    {row.screening && <section aria-label="Screening status"><h4>Screening &amp; content review</h4>
      <p>{row.screening.decision ? `Owner decision recorded: ${row.screening.decision}` : ({pending:"Technical checks queued",running:"Technical checks in progress",retry_wait:"Provider unavailable — retry scheduled",manual_required:"Technical checks complete — manual content review required",blocked:"Technical checks blocked — do not approve this file",failed:"Retry limit reached — owner investigation required"} as Record<string,string>)[row.screening.status]}</p>
      <p>Automated content screening: not connected. Encoding and privacy checks do not establish that content is acceptable.</p>
      <p>Attempts: {row.screening.attempts} / {row.screening.maxAttempts} · Media version: {row.screening.mediaVersion}</p>
      {row.screening.status === "retry_wait" && <p>Next retry after {new Date(row.screening.nextAttemptAt).toLocaleString()}</p>}
      <details><summary>Findings and job references</summary><p>Check provider: {row.screening.provider}<br/>Job: {row.screening.jobId}<br/>Provider reference: {row.screening.providerReference}</p><ul>{row.screening.findings.map((f,i)=><li key={i}><b>{f.code.replaceAll("_"," ")}</b>: {f.detail}</li>)}</ul></details>
      {editable && !row.screening.decision && ["pending","retry_wait"].includes(row.screening.status) && <button disabled={busy} onClick={()=>void action(row,"screen")}>{row.screening.status === "pending"?"Run technical checks":"Retry technical checks"}</button>}
    </section>}
    {["rejected","failed"].includes(row.status) && <p>Use Upload video above to submit a replacement. The replacement receives its own screening and owner decision.</p>}
    {isOwner && ["provisioning","failed"].includes(row.status) && <button disabled={busy} onClick={()=>void action(row,"inspect")}>Check upload connection</button>}
    {editable&&row.status==="uploading"&&<button disabled={busy} onClick={()=>void action(row,"refresh")}>Check processing</button>}
    {editable&&["quarantined","approved"].includes(row.status)&&<button disabled={busy} onClick={()=>void action(row,"preview")}>Watch private preview</button>}
    {isOwner&&row.status==="quarantined"&&<div><label>Review notes<textarea value={notes} maxLength={2000} onChange={(event)=>setNotes(event.target.value)} placeholder="Record your content, rights and course-fit decision."/></label><label className="csCheck"><input type="checkbox" checked={confirmed} onChange={(event)=>setConfirmed(event.target.checked)}/>I watched the complete video, checked the findings and rights declaration, and performed the content review manually.</label><button disabled={busy||!confirmed||notes.trim().length<10||row.screening?.status!=="manual_required"} onClick={()=>void action(row,"approve",notes)}>Approve for attachment</button><button disabled={busy||!confirmed||notes.trim().length<10} onClick={()=>void action(row,"reject",notes)}>Reject video</button></div>}
    {editable&&draft&&row.status==="approved"&&<button disabled={busy} onClick={()=>void action(row,"attach")}>Attach to this draft</button>}
  </article>;
}
