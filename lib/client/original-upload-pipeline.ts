import { fileResumeFingerprint, inferredVideoMimeType, jitteredUploadBackoff, retryAfterMilliseconds, type UploadableVideo, type UploadProgress } from "./media-upload-pipeline";
type OriginalUpload={id:string;status:string;byteSize:number;clientFingerprintSha256:string;partSize:number;totalParts:number;uploadedParts:Array<{partNumber:number;byteSize:number}>;verifiedAt:string|null;integrity:{algorithm:string;checksum:string}|null};
type Options={fetcher?:typeof fetch;storage?:Pick<Storage,"getItem"|"setItem"|"removeItem">|null;signal?:AbortSignal;onProgress?:(value:UploadProgress)=>void;wait?:(ms:number)=>Promise<void>};
function stopped(signal?:AbortSignal){signal?.throwIfAborted();}
export async function retainOriginal(file:UploadableVideo,scope:{kind:"channel"|"course";id:string},options:Options={}){
  const fetcher=options.fetcher??fetch;const wait=options.wait??((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
  stopped(options.signal);
  options.onProgress?.({stage:"fingerprint",percent:0,message:"Checking the original video…"});
  const fingerprint=await fileResumeFingerprint(file,options.signal);
  const body={scopeKind:scope.kind,scopeId:scope.id,filename:file.name,mimeType:inferredVideoMimeType(file),byteSize:file.size,clientFingerprintSha256:fingerprint};
  const cacheKey=`tngo:original:${scope.kind}:${scope.id}:${file.size}:${encodeURIComponent(file.name)}:${fingerprint}`;
  let key:string|null=null;try{key=options.storage?.getItem(cacheKey)??null;}catch{/* Storage is optional. */}
  if(!key){key=crypto.randomUUID();try{options.storage?.setItem(cacheKey,key);}catch{/* Storage is optional. */}}
  async function call(path:string,init:RequestInit,retry=true){
    for(let attempt=0;;attempt++){
      stopped(options.signal);
      const response=await fetcher(path,{...init,signal:options.signal});
      if(response.ok)return response.json();
      const data=await response.json().catch(()=>({})) as {error?:string;message?:string};
      if(!retry||attempt>=4||!(response.status===429||response.status>=500||data.error==="ORIGINAL_BUSY"))
        throw Object.assign(new Error(data.message||"The original could not be safely retained."),{code:data.error});
      await wait(retryAfterMilliseconds(response)??jitteredUploadBackoff(attempt));stopped(options.signal);
    }
  }
  const open=()=>call("/api/studio/originals",{method:"POST",headers:{"content-type":"application/json","idempotency-key":key!},body:JSON.stringify(body)},false) as Promise<{upload:OriginalUpload}>;
  let payload:{upload:OriginalUpload};
  try { payload=await open(); }
  catch(error){
    if(!(error instanceof Error)||!("code" in error)||error.code!=="ORIGINAL_EXPIRED")throw error;
    key=crypto.randomUUID();try{options.storage?.setItem(cacheKey,key);}catch{/* Storage is optional. */}
    payload=await open();
  }
  const row=payload.upload;
  if(!row||!/^original_[a-f0-9-]{36}$/.test(row.id)||row.byteSize!==file.size||row.clientFingerprintSha256!==fingerprint||row.partSize!==8388608||row.totalParts!==Math.ceil(file.size/row.partSize))
    throw new Error("The archive session does not match this original.");
  const base=`/api/studio/originals/${encodeURIComponent(row.id)}`;
  if(row.status!=="verified"){
    const accepted=new Set(row.uploadedParts.map(p=>p.partNumber));
    for(let part=1;part<=row.totalParts;part++){
      stopped(options.signal);if(accepted.has(part))continue;
      const begin=(part-1)*row.partSize;const end=Math.min(file.size,begin+row.partSize);
      await call(`${base}/parts/${part}`,{method:"PUT",headers:{"content-type":"application/octet-stream"},body:file.slice(begin,end)});
      options.onProgress?.({stage:"uploading",percent:Math.round(end/file.size*85),message:"Retaining your original video…"});
    }
  }
  // Always ask the server to recheck object identity, even when the initial receipt says verified.
  for(let pass=0;pass<=Math.ceil(row.totalParts/3);pass++){
    payload=await call(base,{method:"POST"}) as {upload:OriginalUpload};
    if(payload.upload?.id!==row.id)throw new Error("The original verification reply does not match this upload.");
    if(payload.upload.status==="verified"){
      if(!payload.upload.verifiedAt||payload.upload.integrity?.algorithm!=="sha256_part_manifest_v1"||!/^[a-f0-9]{64}$/.test(payload.upload.integrity.checksum))
        throw new Error("The original verification receipt is incomplete.");
      options.onProgress?.({stage:"complete",percent:100,message:"Original retained and verified. Preparing private playback…"});
      return {originalId:row.id,clientFingerprintSha256:fingerprint,integrity:payload.upload.integrity};
    }
    options.onProgress?.({stage:"verifying",percent:90,message:"Verifying the retained original…"});
  }
  throw new Error("The original verification is incomplete. Retry this file to continue.");
}
