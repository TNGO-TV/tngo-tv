import test from "node:test";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateAcceptance,validateCheckpointReceipt} from "../scripts/lib/checkpoint-schema.mjs";
const baseline=JSON.parse(readFileSync(new URL("../docs/testing/NEXT15-ACCEPTANCE-MATRIX-20261008.json",import.meta.url),"utf8"));
const fixture=()=>structuredClone(baseline);
test("checkpoint accepts recorded criteria and handles absent remainingWork without mutating source",()=>{
 const value=fixture();delete value.tasks[0].remainingWork;const before=JSON.stringify(value);
 const result=validateAcceptance(value,baseline);assert.equal(result.count,8);assert.equal(result.unfinished.length,7);
 assert.equal(result.unfinished[0].gap,value.tasks[0].open);assert.equal(JSON.stringify(value),before);
});
test("explicit null, arrays, malformed objects and incorrect field types fail cleanly",()=>{
 for(const broken of [null,[],"pending",{}, {owner:"Command",gap:null,nextStep:"Continue"}]){
  const value=fixture();value.tasks[0].remainingWork=broken;assert.throws(()=>validateAcceptance(value,baseline),/CHECKPOINT_SCHEMA/);
 }
 for(const broken of [null,[],{}, {tasks:null}])assert.throws(()=>validateAcceptance(broken,baseline),/CHECKPOINT_SCHEMA/);
});
test("changed criteria, acceptance flags, counts or duplicate tasks are rejected",()=>{
 for(const mutate of [v=>v.tasks[0].closureCriteria.push("Weakened criterion"),v=>v.tasks[0].technicalTaskAccepted=true,v=>v.tasks[0].originalTaskClosed=null,v=>v.technicalAcceptedCount=15,v=>v.tasks[1].id=1]){
  const value=fixture();mutate(value);assert.throws(()=>validateAcceptance(value,baseline),/CHECKPOINT_SCHEMA/);
 }
});
const acceptance=validateAcceptance(baseline);
const receipt=()=>({recordedAt:new Date().toISOString(),sourceRevision:"a".repeat(40),verifiedCodeRevision:"b".repeat(40),scope:"Integration source and evidence only",deployed:false,olderBackupsPreserved:true,technicalAcceptance:acceptance,
 canonical:{sourceRevision:"b".repeat(40),typecheck:"pass",lint:"pass",build:"pass",tests:{tests:11,pass:10,fail:0,skipped:1},logSha256:"c".repeat(64)},
 source:{path:"/assigned/integration",bundleSha256:"d".repeat(64),archiveSha256:"e".repeat(64),trackedFilesVerified:10,bareRestoreFsck:"pass",archiveGitBlobComparison:"pass"},dirtyInventory:["?? preserved-cache"],coverageExclusions:["Changing lane worktrees","Production databases and credentials"]});
test("receipt validates restored source, evidence revision and explicit unfinished work",()=>{
 const value=receipt();assert.deepEqual(validateCheckpointReceipt(value,acceptance),value);
});
test("receipt rejects missing restore proof, null fields, failed/incomplete tests and excluded-work ambiguity",()=>{
 for(const mutate of [v=>v.source=null,v=>v.source.bareRestoreFsck="unknown",v=>v.canonical.tests.fail=1,v=>v.canonical.tests.tests=12,v=>v.canonical.tests.pass="10",v=>v.coverageExclusions=[],v=>v.dirtyInventory=null,v=>v.technicalAcceptance=null,v=>v.canonical.sourceRevision="f".repeat(40)]){
  const value=receipt();mutate(value);assert.throws(()=>validateCheckpointReceipt(value,acceptance),/CHECKPOINT_SCHEMA/);
 }
});

test("writer CLI rejects explicit null receipt and malformed root rather than returning acceptance success",()=>{
 for(const input of [null,[],{matrix:baseline,baseline,receipt:null}]){
  const result=spawnSync(process.execPath,["scripts/lib/checkpoint-schema.mjs"],{input:JSON.stringify(input),encoding:"utf8"});
  assert.equal(result.status,1);assert.equal(result.stdout,"");assert.match(result.stderr,/CHECKPOINT_SCHEMA/);
 }
 const accepted=spawnSync(process.execPath,["scripts/lib/checkpoint-schema.mjs"],{input:JSON.stringify({matrix:baseline,baseline}),encoding:"utf8"});
 assert.equal(accepted.status,0);assert.equal(JSON.parse(accepted.stdout).count,8);
});
