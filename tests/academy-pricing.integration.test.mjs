import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import test from "node:test";
import ts from "typescript";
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
  class InputError extends Error {constructor(code,message,status=400){super(message);this.status=status;}}
  let scope={principal:{actor:"owner@example.com",accountUserId:"clerk:owner"},course:{status:"draft",version:1},response:null};
  const route=await load("app/api/academy-studio/courses/[courseId]/pricing/route.ts",{getD1:()=>db,AcademyStudioInputError:InputError,academyStudioError:error=>Response.json({message:error.message},{status:error.status||500}),readAcademyStudioJson:request=>request.json(),requestId:()=>"fixture-request",requireAcademyCourse:async(_request,id,role,options)=>{assert.equal(role,"brand_editor");assert.equal(options.sameOrigin,true);return scope;}});
  const patch=(body)=>route.PATCH(new Request("https://tngotv.com/pricing",{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify(body)}),{params:Promise.resolve({courseId:"course"})});
  return {raw,patch,setScope:value=>{scope=value;}};
}
const paid={expectedVersion:1,accessModel:"paid",priceMinor:4999,currency:"USD"};
test("creator pricing saves exact cents and audit evidence atomically without activating checkout",async()=>{
 const f=await fixture();try {
  assert.equal((await f.patch(paid)).status,200);
  assert.deepEqual({...f.raw.prepare("SELECT access_model,price_minor,currency,version FROM academy_courses").get()},{access_model:"paid",price_minor:4999,currency:"USD",version:2});
  const audit=JSON.parse(f.raw.prepare("SELECT payload_json FROM audit_events").get().payload_json);assert.equal(audit.previousAccessModel,"free");assert.equal(audit.priceMinor,4999);assert.equal(audit.accountUserId,"clerk:owner");
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_course_commerce").get().n,0);
  assert.equal((await f.patch({...paid,priceMinor:100})).status,409,"stale database version denied even if scope lookup was earlier");
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n,1,"stale changes must not write audit claims");
 }finally{f.raw.close();}
});
test("pricing rejects invalid inputs and scoped/locked access",async()=>{
 const f=await fixture();try {
  for(const bad of [{priceMinor:1.5},{priceMinor:-1},{priceMinor:0},{priceMinor:"4999"},{currency:"ZAR"},{accessModel:"free"},{accessModel:"subscription"}])assert.equal((await f.patch({...paid,...bad})).status,400);
  f.setScope({response:new Response(null,{status:403})});assert.equal((await f.patch(paid)).status,403);
  f.setScope({response:null,course:{status:"published",version:1}});assert.equal((await f.patch(paid)).status,409);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n,0);
 }finally{f.raw.close();}
});
