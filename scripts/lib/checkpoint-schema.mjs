// Source-only checkpoint validation. Never edits acceptance records or creates backups.
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const object=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
const fail=message=>{throw new Error("CHECKPOINT_SCHEMA: "+message);};
const expect=(condition,message)=>{if(!condition)fail(message);};
const text=(v,label)=>expect(typeof v==="string"&&v.trim().length>0,label+" must be nonempty text");
const sha=(v,length,label)=>expect(typeof v==="string"&&new RegExp("^[a-f0-9]{"+length+"}$").test(v),label+" invalid hash");
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validateAcceptance(matrix,baseline=matrix){
 expect(object(matrix)&&Array.isArray(matrix.tasks)&&matrix.tasks.length===15,"15 tasks required");
 expect(object(baseline)&&Array.isArray(baseline.tasks)&&baseline.tasks.length===15,"baseline required");
 const ids=new Set(),accepted=[],unfinished=[];
 for(const task of matrix.tasks){
  expect(object(task)&&Number.isInteger(task.id)&&task.id>=1&&task.id<=15&&!ids.has(task.id),"unique task IDs required");ids.add(task.id);
  text(task.title,"task title");expect(Array.isArray(task.closureCriteria)&&task.closureCriteria.length>0,"closure criteria required");
  task.closureCriteria.forEach(v=>text(v,"criterion"));
  expect(typeof task.technicalTaskAccepted==="boolean"&&typeof task.originalTaskClosed==="boolean","boolean acceptance flags required");
  expect(task.technicalTaskAccepted===task.originalTaskClosed,"acceptance flags disagree");
  const original=baseline.tasks.find(t=>t.id===task.id);expect(object(original),"baseline task missing");
  expect(same(task.closureCriteria,original.closureCriteria)&&task.technicalTaskAccepted===original.technicalTaskAccepted&&task.originalTaskClosed===original.originalTaskClosed,"original criteria and acceptance must remain unchanged");
  let remaining;
  if(!Object.hasOwn(task,"remainingWork")){
   // Legacy absence has a defined fallback; malformed explicit values are rejected.
   text(task.owner,"fallback owner");text(task.open,"fallback gap");
   remaining={owner:task.owner,gap:task.open,nextStep:"Continue against the unchanged original criteria; see recorded gap."};
  }else{
   expect(object(task.remainingWork),"remainingWork must be an object when present");
   for(const key of ["owner","gap","nextStep"])text(task.remainingWork[key],"remainingWork."+key);
   remaining=structuredClone(task.remainingWork);
  }
  if(task.technicalTaskAccepted)accepted.push(task.id);else unfinished.push({id:task.id,title:task.title,...remaining});
 }
 accepted.sort((a,b)=>a-b);unfinished.sort((a,b)=>a.id-b.id);
 expect(same(matrix.technicalTasksAccepted,accepted)&&matrix.technicalAcceptedCount===accepted.length,"acceptance summary mismatch");
 return {accepted,count:accepted.length,total:15,criteriaUnchanged:true,unfinished};
}
export function validateCheckpointReceipt(value,acceptance){
 expect(object(value),"receipt must be object");
 expect(typeof value.recordedAt==="string"&&Number.isFinite(Date.parse(value.recordedAt)),"receipt time required");
 for(const key of ["sourceRevision","verifiedCodeRevision"])sha(value[key],40,key);
 text(value.scope,"scope");expect(value.deployed===false&&value.olderBackupsPreserved===true,"source-only preservation flags required");
 expect(object(value.technicalAcceptance)&&same(value.technicalAcceptance,acceptance),"receipt acceptance differs");
 expect(object(value.canonical)&&value.canonical.sourceRevision===value.verifiedCodeRevision,"canonical revision mismatch");
 for(const key of ["typecheck","lint","build"])expect(value.canonical[key]==="pass",key+" not passed");
 const counts=value.canonical.tests;expect(object(counts),"test counts required");
 for(const key of ["tests","pass","fail","skipped"])expect(Number.isInteger(counts[key])&&counts[key]>=0,"invalid test count "+key);
 expect(counts.tests>0&&counts.fail===0&&counts.pass+counts.skipped===counts.tests,"incomplete or failing suite");sha(value.canonical.logSha256,64,"canonical log");
 expect(object(value.source),"source receipt required");text(value.source.path,"source path");
 for(const key of ["bundleSha256","archiveSha256"])sha(value.source[key],64,key);
 expect(Number.isInteger(value.source.trackedFilesVerified)&&value.source.trackedFilesVerified>0,"verified source files required");
 expect(value.source.bareRestoreFsck==="pass"&&value.source.archiveGitBlobComparison==="pass","restore verification required");
 expect(Array.isArray(value.dirtyInventory)&&value.dirtyInventory.every(v=>typeof v==="string"),"dirty inventory required");
 expect(Array.isArray(value.coverageExclusions)&&value.coverageExclusions.length>0,"coverage exclusions required");value.coverageExclusions.forEach(v=>text(v,"exclusion"));
 return structuredClone(value);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const input=JSON.parse(readFileSync(0,"utf8"));expect(object(input),"validation request must be object");const acceptance=validateAcceptance(input.matrix,input.baseline);
  console.log(JSON.stringify(Object.hasOwn(input,"receipt")?validateCheckpointReceipt(input.receipt,acceptance):acceptance));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
