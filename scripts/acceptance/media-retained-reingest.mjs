// Isolated path acceptance: actual services/routes/SQLite, explicit object/provider adapters.
import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {fixture,retained,scope,input,digest,InputError} from "../../tests/support/media-original-fixture.mjs";
const sourceRoot=path.resolve(process.argv[2]||process.cwd());
const output=path.resolve(process.argv[3]||".sites-runtime/media-retained-reingest");
assert.ok(output.startsWith(path.resolve(".sites-runtime")+path.sep));
await mkdir(output,{mode:0o700});
const sourceFiles=["lib/server/media-originals.ts","lib/server/video-provider-adapters.ts","lib/server/academy-media.ts","lib/server/r2-range.ts","app/api/internal/original-source/[originalId]/route.ts","app/api/brand-studio/channels/[slug]/stream-uploads/route.ts"];
const sourceHashes=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,await digest(await readFile(path.join(sourceRoot,file)))])));
const bytes=await readFile(path.join(sourceRoot,"public/tngo-system-test.mp4"));
const apiError=(code,message,status=400)=>Response.json({code,message},{status});
const errorResponse=e=>apiError(e.code||"FIXTURE_ERROR",e.message,e.status||500);
const results=[];
function snapshot(raw){return {tables:["media_original_uploads","media_original_parts","media_original_receipts","media_original_deliveries","media_assets","media_uploads","academy_media_uploads","channels","official_channel_media","broadcast_events"].map(name=>{
 const statement=raw.prepare("SELECT * FROM "+name),columns=statement.columns().map(c=>({name:c.name,hidden:0}));
 return {name,rowid:null,columns,rows:statement.all().map(row=>columns.map(c=>row[c.name]===null?["null",null]:typeof row[c.name]==="number"?["integer",String(row[c.name])]:["text",row[c.name]]))};
})};}
// Academy media re-ingest used the removed /api/academy-studio/courses/** routes; brand uploads remain.
for(const kind of ["brand"]){
 const directory=path.join(output,kind);await mkdir(directory,{mode:0o700});
 const target=kind==="brand"?scope:{...scope,kind:"course",id:"course"};
 const original=await fixture({sourceRoot});let backup,oldId;
 try{
  const saved=await retained(original,{bytes,target});oldId=saved.id;
  const receipt=await original.service.requireOriginalReceipt(saved.id,target,{filename:input.filename,byteSize:bytes.length});
  const object=original.objects.get(receipt.storage_key);await writeFile(path.join(directory,"retained-object.bin"),object.bytes,{mode:0o600});
  backup=[{metadata:{key:object.key,size:object.size,etag:object.etag,version:"isolated-fixture-version",customMetadata:object.customMetadata},file:"retained-object.bin",sha256:await digest(object.bytes)}];
  await writeFile(path.join(directory,"objects.json"),JSON.stringify(backup),{mode:0o600});
  await writeFile(path.join(directory,"database.json"),JSON.stringify(snapshot(original.raw)),{mode:0o600});
  original.objects.clear();assert.equal(original.objects.size,0);
 }finally{original.raw.close();}
 const python=`import importlib.util,json,sys
from pathlib import Path
s=importlib.util.spec_from_file_location('custody','scripts/capture-owner-recovery.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
p=Path(sys.argv[1]);print(json.dumps(m.verify_original_custody(json.loads((p/'database.json').read_text()),json.loads((p/'objects.json').read_text()),p)))`;
 const checked=spawnSync("python3",["-B","-c",python,directory],{encoding:"utf8"});assert.equal(checked.status,0,checked.stderr);
 const custody=JSON.parse(checked.stdout);assert.equal(custody.verified_originals,1);assert.equal(custody.verified_bytes,bytes.length);
 const restored=await readFile(path.join(directory,custody.receipts[0].file));assert.equal(await digest(restored),custody.receipts[0].restored_file_sha256);
 const f=await fixture({sourceRoot});
 try{
  const fresh=await retained(f,{bytes:restored,target});assert.notEqual(fresh.id,oldId);
  const ranges=await f.load("lib/server/r2-range.ts",{apiError});
  const source=await f.load("app/api/internal/original-source/[originalId]/route.ts",{getD1:()=>f.db,getMediaBucket:()=>f.bucket,...f.signer,...ranges,apiError});
  let copied=0,sourceHash=null,rangedHash=null;
  f.onCopy(async url=>{
   const ctx={params:Promise.resolve({originalId:fresh.id})};
   const response=await source.GET(new Request(url),ctx);assert.equal(response.status,200);
   const actual=Buffer.from(await response.arrayBuffer());assert.deepEqual(actual,restored);sourceHash=await digest(actual);copied++;
   const ranged=await source.GET(new Request(url,{headers:{range:"bytes=3-38"}}),ctx);assert.equal(ranged.status,206);
   const slice=Buffer.from(await ranged.arrayBuffer());assert.deepEqual(slice,restored.subarray(3,39));rangedHash=await digest(slice);
   await writeFile(path.join(directory,"provider-input.mp4"),actual,{mode:0o600});
  });
  let route,ctx,url,body;
  if(kind==="brand"){
   f.raw.exec("INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)VALUES('channel_fixture','org_tngo','fixture','Fixture','manufacturer','verified','active'); INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by)VALUES('channel_fixture','org_tngo','active','terms_v1','owner@example.com','owner@example.com');");
   route=await f.load("app/api/brand-studio/channels/[slug]/stream-uploads/route.ts",{getD1:()=>f.db,...await f.load("lib/domain/media-intake.ts"),...await f.load("lib/domain/upload-standard.ts"),...f.service,...f.provider,BrandStudioInputError:InputError,brandStudioError:errorResponse,
    requireBrandChannel:async()=>({principal:{actor:scope.actor,organizationId:scope.organizationId},channel:{id:scope.id,slug:"fixture",name:"Fixture",role:"owner"}}),assertStreamProviderConfigured:()=>{},STREAM_ALLOWED_ORIGINS:["tngo.tv"],readBoundedJson:r=>r.json(),sha256Hex:digest,requestId:()=>crypto.randomUUID(),apiError,channelAuditStatement:async()=>f.db.prepare("SELECT 1")});
   ctx={params:Promise.resolve({slug:"fixture"})};url="https://tngo.tv/api/brand-studio/channels/fixture/stream-uploads";
   body={...input,byteSize:restored.length,title:"Restored fixture",contentCategory:"product_overview",rightsOwner:"Fixture",rightsConfirmed:true,musicRightsStatus:"none",publicReleaseConfirmed:false,durationSeconds:60,width:1920,height:1080,orientation:"landscape",originalId:fresh.id};
  }else{
   f.raw.exec(`INSERT INTO organization_memberships(id,organization_id,user_email,role,status)VALUES('academy_owner','org_tngo','owner@example.com','owner','active');
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status)VALUES('academy','org_tngo','academy','Academy','academy','verified','active');
    INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by)VALUES('course','org_tngo','academy','course','Course','education',1,'owner@example.com');
    INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by)VALUES('course','org_tngo','academy','fixture','${"a".repeat(64)}','owner@example.com','owner@example.com');
    INSERT INTO academy_modules(id,organization_id,course_id,slug,title,sort_order,create_idempotency_key,create_request_sha256,created_by,updated_by)VALUES('module','org_tngo','course','module','Module',1,'module-key','${"b".repeat(64)}','owner@example.com','owner@example.com');
    INSERT INTO episodes(id,organization_id,programme_id,slug,title,created_by)VALUES('lesson','org_tngo','course','lesson','Lesson','owner@example.com');
    INSERT INTO academy_lessons(episode_id,organization_id,course_id,module_id,lesson_type,create_idempotency_key,create_request_sha256,created_by,updated_by)VALUES('lesson','org_tngo','course','module','video','lesson-key','${"c".repeat(64)}','owner@example.com','owner@example.com');`);
   const media=await f.load("lib/server/academy-media.ts",{getD1:()=>f.db,...await f.load("lib/domain/media-intake.ts"),...f.service,...f.provider,sha256Hex:digest,AcademyStudioInputError:InputError,assertStreamProviderConfigured:()=>{}});
   route=await f.load("app/api/academy-studio/courses/[courseId]/media/route.ts",{getD1:()=>f.db,...media,consumeAcademyLimit:async()=>{},requireAcademyCourse:async()=>({course:{status:"draft",version:1},principal:{actor:scope.actor,accountUserId:"clerk:owner"}}),readAcademyStudioJson:r=>r.json(),academyStudioError:errorResponse,apiError});
   ctx={params:Promise.resolve({courseId:"course"})};url="https://tngo.tv/api/academy-studio/courses/course/media";
   body={...input,byteSize:restored.length,purpose:kind==="academy_lesson"?"lesson":"trailer",lessonId:kind==="academy_lesson"?"lesson":null,idempotencyKey:crypto.randomUUID(),expectedCourseVersion:1,rightsOwner:"Fixture",rightsConfirmed:true,musicRights:"none",originalId:fresh.id};
  }
  const key=crypto.randomUUID();const request=value=>new Request(url,{method:"POST",headers:{origin:"https://tngo.tv","content-type":"application/json","idempotency-key":key},body:JSON.stringify(value)});
  const missing=await route.POST(request({...body,originalId:undefined}),ctx);assert.equal(missing.status,409);assert.equal(copied,0);
  const foreign=await retained(f,{bytes:restored,target:{...target,organizationId:"org_other"}});
  const wrong=await route.POST(request({...body,originalId:foreign.id}),ctx);assert.equal(wrong.status,409);assert.equal(copied,0);
  f.loseAck();const lost=await route.POST(request(body),ctx);assert.equal(lost.status,503);assert.equal(copied,1);
  const resumed=await route.POST(request(body),ctx);assert.ok([200,201].includes(resumed.status),JSON.stringify(await resumed.clone().json()));
  const replay=await route.POST(request(body),ctx);assert.ok([200,201].includes(replay.status));assert.equal(copied,1);assert.equal(f.counts().providerCalls,1);
  assert.equal(f.raw.prepare("SELECT status FROM media_original_deliveries").get().status,"accepted");
  results.push({path:kind,sourceOriginalId:oldId,newOriginalId:fresh.id,bytes:restored.length,sha256:sourceHash,rangeSha256:rangedHash,offlineCustodyVerified:true,originalObjectStoreRemovedBeforeRestore:true,actualIntakeRoute:true,actualSignedSourceAndRanges:true,missingAndCrossCompanyRejected:true,lostReplyRecoveredWithoutSecondCopy:true,providerControl:"explicit fixture adapter",remoteDurability:false});
 }finally{f.raw.close();}
}
for(const file of sourceFiles)assert.equal(await digest(await readFile(path.join(sourceRoot,file))),sourceHashes[file],"Source changed during acceptance: "+file);
const report={passed:true,sourceRoot,sourceHashes,results,scope:"Isolated retained test objects and actual route/service composition; authorization is a scoped fixture, provider control/object storage simulated. No production upload or regional observation.",realProviderDelivery:false};
await writeFile(path.join(output,"results.json"),JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report));
