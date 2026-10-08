import { constants } from "node:fs";
import { open, lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

const MAX_SEGMENT=1024*1024, MAX_JOURNAL=32*1024*1024, MAX_RECORDS=65536;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const fail=code=>{throw Error(code);};
const canonical=value=>{
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>JSON.stringify(k)+":"+canonical(v)).join(",")+"}";
 return JSON.stringify(value);
};
async function privateDirectory(directory){
 const stats=await lstat(directory);
 if(!stats.isDirectory()||stats.isSymbolicLink()||(stats.mode&0o077)!==0
   ||(typeof process.getuid==="function"&&stats.uid!==process.getuid())||await realpath(directory)!==directory)
  fail("CAPTURE_SPOOL_PATH_INVALID");
 const handle=await open(directory,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);
 try{await handle.sync();}finally{await handle.close();}
}
async function privateFile(file,limit){
 const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const stats=await handle.stat();
  if(!stats.isFile()||(stats.mode&0o077)!==0||stats.size>limit
   ||(typeof process.getuid==="function"&&stats.uid!==process.getuid()))fail("CAPTURE_SPOOL_FILE_INVALID");
  return handle;
 }catch(error){await handle.close();throw error;}
}
async function boundedFile(file,limit){
 const handle=await privateFile(file,limit);
 try{
  const data=Buffer.alloc(limit+1);let length=0;
  while(length<data.length){
   const next=await handle.read(data,length,data.length-length,null);
   if(!next.bytesRead)break;length+=next.bytesRead;
  }
  if(length>limit)fail("CAPTURE_SPOOL_FILE_INVALID");
  await handle.sync();
  return data.subarray(0,length);
 }finally{await handle.close();}
}

/** VPS local storage composition only. This opens no listener and grants no authority. */
export function createPrivateBroadcastSpoolReader(root){
 if(typeof root!=="string"||!path.isAbsolute(root))fail("CAPTURE_SPOOL_ROOT_INVALID");
 const directory=path.resolve(root);
 async function exactSession(session){
  if(!UUID.test(session?.id)||session.organization_id!=="org_tngo"||session.channel_id!=="channel_tngo_originals")
   fail("CAPTURE_SPOOL_CONTEXT_INVALID");
  await privateDirectory(directory);
  const capture=path.join(directory,session.id);
  await privateDirectory(capture);
  const bytes=await boundedFile(path.join(capture,"context.json"),4096);
  let value;
  try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));}catch{fail("CAPTURE_SPOOL_CONTEXT_INVALID");}
  const expected={organizationId:session.organization_id,channelId:session.channel_id,eventId:session.event_id,
   eventVersion:session.source_event_version,providerInputId:session.provider_input_id,sourceSessionId:session.id,
   sourceKind:"encoder_ingress",container:session.container};
  const encoded=canonical(expected);
  if(canonical(value)!==encoded||createHash("sha256").update(encoded).digest("hex")!==session.context_sha256)
   fail("CAPTURE_SPOOL_CONTEXT_MISMATCH");
  return capture;
 }
 async function scan(session,wanted){
  const capture=await exactSession(session),handle=await privateFile(path.join(capture,"receipts.jsonl"),MAX_JOURNAL);
  let buffered=Buffer.alloc(0),records=0,total=0;
  try{
   for(;;){
    const chunk=Buffer.alloc(8192),{bytesRead}=await handle.read(chunk,0,chunk.length,null);
    if(!bytesRead)break;
    total+=bytesRead;if(total>MAX_JOURNAL)fail("CAPTURE_SPOOL_JOURNAL_LIMIT");
    buffered=Buffer.concat([buffered,chunk.subarray(0,bytesRead)]);
    for(;;){
     const newline=buffered.indexOf(10);if(newline<0)break;
     if(newline+1>8192)fail("CAPTURE_SPOOL_RECEIPT_LIMIT");
     const line=buffered.subarray(0,newline+1);
     buffered=buffered.subarray(newline+1);records++;
     if(records>MAX_RECORDS)fail("CAPTURE_SPOOL_JOURNAL_LIMIT");
     if(wanted===records){await handle.sync();return Buffer.from(line);}
    }
    if(buffered.length>8192)fail("CAPTURE_SPOOL_RECEIPT_LIMIT");
   }
   if(wanted)fail(buffered.length?"CAPTURE_SPOOL_RECEIPT_INCOMPLETE":"CAPTURE_SPOOL_RECEIPT_MISSING");
   await handle.sync();
   return {completeReceipts:records,uncommittedJournalTail:buffered.length>0};
  }finally{await handle.close();}
 }
 return {
  readReceipt:async(session,index)=>{
   if(!Number.isSafeInteger(index)||index<1||index>MAX_RECORDS)fail("CAPTURE_SPOOL_RECEIPT_INVALID");
   return scan(session,index);
  },
  readSegment:async(session,relative)=>{
   if(typeof relative!=="string"||!/^segments\/\d{8}\.bin$/.test(relative))fail("CAPTURE_SPOOL_SEGMENT_INVALID");
   const capture=await exactSession(session);await privateDirectory(path.join(capture,"segments"));
   return boundedFile(path.join(capture,relative),MAX_SEGMENT);
  },
  readJournalBoundary:session=>scan(session),
 };
}
