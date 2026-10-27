import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import test from "node:test";
import ts from "typescript";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";
async function load(file,deps={}) {
  const source=await readFile(new URL(`../${file}`,import.meta.url),"utf8");
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const body=ast.statements.filter((node)=>!ts.isImportDeclaration(node)&&!(ts.isExportDeclaration(node)&&node.moduleSpecifier)).map((node)=>node.getFullText(ast)).join("\n");
  const key=`__media_${crypto.randomUUID().replaceAll("-","")}`;globalThis[key]=deps;
  const js=ts.transpileModule(`const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  try{return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);}finally{delete globalThis[key];}
}
async function fixture() {
  const raw=new DatabaseSync(":memory:");raw.exec("PRAGMA foreign_keys=ON");
  for(const file of (await readdir(new URL("../drizzle/",import.meta.url))).filter((name)=>/^\d.*\.sql$/.test(name)).sort())raw.exec(await readFile(new URL(`../drizzle/${file}`,import.meta.url),"utf8"));
  raw.exec(`INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform');
    INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('owner','org_tngo','owner@example.com','owner','active');
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('academy','org_tngo','firearms-101','Firearms 101','platform','verified','active');
    INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by) VALUES('course','org_tngo','academy','course','Fixture course','education',1,'owner@example.com');
    INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('course','org_tngo','academy','fixture-key','${"a".repeat(64)}','owner@example.com','owner@example.com');`);
  class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}async run(){return {meta:raw.prepare(this.sql).run(...this.args)};}}
  const db={prepare:(sql)=>new Statement(sql),async batch(statements){raw.exec("BEGIN");try{const result=[];for(const statement of statements)result.push(await statement.run());raw.exec("COMMIT");return result;}catch(error){raw.exec("ROLLBACK");throw error;}}};
  const objects=new Map(); let writes=0; let afterPut=()=>{}; let lostReply=false; let onRead=()=>{};
  const bucket={put:async(key,bytes,options)=>{writes++;assert.deepEqual(options.onlyIf,{etagDoesNotMatch:"*"});if(!objects.has(key))objects.set(key,{bytes:Buffer.from(bytes),customMetadata:{...options.customMetadata}});afterPut();if(lostReply)throw Error("lost write reply");},delete:async(key)=>objects.delete(key),get:async(key)=>{onRead(objects.get(key));const object=objects.get(key);return object?{size:object.bytes.length,etag:"fixture-etag",customMetadata:object.customMetadata,arrayBuffer:async()=>Uint8Array.from(object.bytes).buffer}:null;}};
  class InputError extends Error {constructor(code,message,status){super(message);this.code=code;this.status=status;}}
  const image=await load("lib/server/retained-image.ts",{sha256Hex:async bytes=>createHash("sha256").update(Buffer.from(bytes)).digest("hex")});
  const service=await load("lib/server/academy-covers.ts",{...image,getD1:()=>db,getMediaBucket:()=>bucket,AcademyStudioInputError:InputError,...await load("lib/server/channel-artwork.ts"),sha256Hex:async(value)=>createHash("sha256").update(Buffer.from(value)).digest("hex"),apiError:(error,message,status)=>Response.json({error,message},{status})});
  return {raw,db,service,objects,loseReply:()=>{lostReply=true;},onRead:fn=>{onRead=fn;},writes:()=>writes,onPut:(callback)=>{afterPut=callback;}};
}
function form(width=1920,type="image/png") {
  // Structural default; acceptance can supply the recorded real synthetic PNG.
  const bytes=Buffer.alloc(45);Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);
  bytes.writeUInt32BE(13,8);bytes.write("IHDR",12);bytes.writeUInt32BE(width,16);bytes.writeUInt32BE(1080,20);bytes[24]=8;bytes[25]=6;bytes.write("IEND",37);
  const original=process.env.TNGO_RETAINED_IMAGE_FIXTURE&&width===1920?readFileSync(process.env.TNGO_RETAINED_IMAGE_FIXTURE):bytes;
  const data=new FormData();data.set("file",new File([original],"cover.png",{type}));data.set("altText","Course artwork");data.set("rightsOwner","Fixture rights owner");data.set("rightsConfirmed","on");return data;
}
test("cover upload stores private immutable artwork and uses a draft version check",async()=>{
 const f=await fixture();try {
   const result=await f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form());
   assert.equal(result.courseVersion,2);assert.equal(f.writes(),1);
   assert.equal(f.raw.prepare("SELECT cover_asset_id AS id FROM academy_courses").get().id,result.assetId);
   assert.equal((await f.service.courseCoverResponse("course")).status,200);
   assert.equal((await f.service.courseCoverResponse("course",true)).status,404,"draft cover has no public response");
   await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form()),/draft changed/);
   assert.equal(f.writes(),1,"stale requests must not write objects");
   assert.throws(()=>f.raw.exec("UPDATE media_assets SET storage_key='replacement'"),/immutable/);
   assert.throws(()=>f.raw.exec("UPDATE academy_course_covers SET rights_owner='changed'"),/immutable/);
   f.raw.exec("UPDATE academy_courses SET status='archived',archived_by='owner@example.com',archived_at=CURRENT_TIMESTAMP,version=version+1");
   assert.throws(()=>f.raw.exec("UPDATE academy_courses SET cover_asset_id=NULL"),/frozen/);
 }finally{f.raw.close();}
});
test("cover validation rejects mismatched dimensions, MIME and missing rights before storage",async()=>{
 const f=await fixture();try {
   await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form(1080)),/1920/);
   await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form(1920,"image/jpeg")),/matching/);
   const data=form();data.delete("rightsConfirmed");await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,data),/permission/);
   assert.equal(f.writes(),0);
 }finally{f.raw.close();}
});
test("cover multipart reader enforces the actual byte limit without Content-Length",async()=>{
 const f=await fixture();try {
   const request=new Request("https://tngotv.com/upload",{method:"POST",body:new Uint8Array(11*1024*1024)});
   await assert.rejects(()=>f.service.readCoverForm(request),error=>error.status===413);
 }finally{f.raw.close();}
});
test("cover routes check course scope before touching private storage and hide unpublished covers",async()=>{
 let calls=0;
 const route=await load("app/api/academy-studio/courses/[courseId]/cover/route.ts",{requireAcademyCourse:async(_r,_id,role,options)=>{calls++;if(role==="brand_editor")assert.equal(options.sameOrigin,true);return {response:new Response(null,{status:403})};}});
 const context={params:Promise.resolve({courseId:"other-course"})};
 assert.equal((await route.GET(new Request("https://tngotv.com/cover?image=1"),context)).status,403);
 assert.equal((await route.POST(new Request("https://tngotv.com/cover",{method:"POST"}),context)).status,403);assert.equal(calls,2);
 // Public cover route reads the D1 `courses` table (T3); only published TNGO courses may reach storage.
 const t={after:()=>{}};const d1=await d1Fixture(t);
 try{
  d1.raw.exec("UPDATE courses SET cover_key='covers/published.webp' WHERE id='course'");
  d1.raw.exec("INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status,cover_key) VALUES('draft-course','org_tngo','firearms-101','instructor','draft','Draft','draft','covers/draft.webp'),('archived-course','org_tngo','firearms-101','instructor','archived','Archived','archived','covers/archived.webp')");
  const reads=[];
  const env={BUCKET:{get:async(key)=>{reads.push(key);return key==="covers/published.webp"?{body:"img",httpMetadata:{contentType:"image/webp"}}:null;}}};
  const publicRoute=await load("app/api/academy/covers/[slug]/route.ts",{getD1:()=>d1.db,env});
  const get=(slug)=>publicRoute.GET(new Request("https://tngotv.com/cover"),{params:Promise.resolve({slug})});
  for(const slug of ["draft","archived","missing"])assert.equal((await get(slug)).status,404,slug);
  assert.deepEqual(reads,[],"unpublished or unknown covers must not touch storage");
  const published=await get("course");
  assert.equal(published.status,200);assert.equal(published.headers.get("cache-control"),"no-store");assert.equal(published.headers.get("x-content-type-options"),"nosniff");
  assert.deepEqual(reads,["covers/published.webp"]);
 }finally{d1.raw.close();}
});

test("a concurrent draft edit during R2 upload leaves no attached cover or orphan object",async()=>{
 const f=await fixture();try {
   f.onPut(()=>f.raw.exec("UPDATE academy_courses SET version=version+1"));
   await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form()),/draft changed/);
   assert.equal(f.objects.size,0);assert.equal(f.raw.prepare("SELECT count(*) AS n FROM media_assets").get().n,0);
   assert.equal(f.raw.prepare("SELECT cover_asset_id AS id FROM academy_courses").get().id,null);
 }finally{f.raw.close();}
});

for(const fault of ["missing","corrupt","cross-course"])
test("cover cannot attach unverified stored original: "+fault,async()=>{
 const f=await fixture();try{
  f.onRead(object=>{if(fault==="missing")f.objects.clear();else if(fault==="corrupt")object.bytes[0]^=1;else object.customMetadata.course="other-course";});
  await assert.rejects(()=>f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form()),e=>e.code==="ACADEMY_COVER_STORAGE_UNVERIFIED");
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_course_covers").get().n,0);
  assert.equal(f.raw.prepare("SELECT cover_asset_id FROM academy_courses").get().cover_asset_id,null);
 }finally{f.raw.close();}
});
test("lost cover write response resolves only from exact retained bytes; corruption later cannot be delivered",async()=>{
 const f=await fixture();try{
  f.loseReply();await f.service.saveCourseCover("course","owner@example.com","clerk:fixture",1,form());
  assert.equal(f.objects.size,1);assert.equal((await f.service.courseCoverResponse("course")).status,200);
  const object=[...f.objects.values()][0];object.customMetadata={};
  assert.equal((await f.service.courseCoverResponse("course")).status,200,"unchanged historical cover bytes remain readable");
  object.bytes[0]^=1;assert.equal((await f.service.courseCoverResponse("course")).status,404);
 }finally{f.raw.close();}
});
