import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {AsyncLocalStorage} from "node:async_hooks";
import {readFile,readdir,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {load,insert} from "../../tests/helpers/studios-fixture.mjs";
import {readVpsApiKey} from "../../integrations/odoo-candidate/catalog-service/file-store.js";
const UUID="7b5caf59-f1b2-4360-ad45-d40e02741794",NATIVE="https://tngo-tv-test-12102026.odoo.com",APP="https://qa-app.example.test";
const run=new Date().toISOString().replace(/[^0-9]/g,"");
const dir=resolve(".sites-runtime/task10-connected-"+run);await mkdir(dir,{recursive:true,mode:0o700});
const filename=resolve(dir,"app.sqlite"),raw=new DatabaseSync(filename);raw.exec("PRAGMA foreign_keys=ON");
const result={recordedAt:new Date().toISOString(),uuid:UUID,nativeOrigin:NATIVE,applicationOrigin:APP,applicationDatabase:filename,authentication:"Controlled existing acceptance Clerk test identities; no external Clerk login/user creation",sourceKind:"odoo_native_unpaid",nativeWrites:0,providerEventsFabricated:0,checks:[],nativeCalls:[],status:"running"};
const context={allowed_company_ids:[1],website_id:1,active_test:false};
let lastNativeCall=0;
const nativeFetch=async(url,init)=>{await new Promise(resolve=>setTimeout(resolve,Math.max(0,1100-(Date.now()-lastNativeCall))));lastNativeCall=Date.now();assert.equal(new URL(url).origin,NATIVE);assert.equal(init.method,"POST");assert.equal(init.redirect,"error");const response=await fetch(url,init);result.nativeCalls.push({path:new URL(url).pathname,status:response.status});return response;};
let verifiedAt=0,verifiedUuid=null;
async function readUuid(force=false){if(!force&&Date.now()-verifiedAt<5000&&verifiedUuid===UUID)return verifiedUuid;
 const key=await readVpsApiKey(),url=NATIVE+"/json/2/ir.config_parameter/get_param";
 const response=await nativeFetch(url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({key:"database.uuid",context}),redirect:"error",cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
 assert.equal(response.status,200);assert.equal(response.url,url);assert.equal(response.redirected,false);const uuid=await response.json();assert.equal(uuid,UUID);verifiedAt=Date.now();verifiedUuid=uuid;return uuid;
}
let tail=Promise.resolve();
class Statement{constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}async run(){if(this.sql.trimStart().startsWith("SELECT")){raw.prepare(this.sql).all(...this.args);return {success:true,meta:{changes:0}};}return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}}
const db={prepare:sql=>new Statement(sql),batch(statements){const task=tail.then(async()=>{raw.exec("BEGIN IMMEDIATE");try{const out=[];for(const s of statements)out.push(await s.run());raw.exec("COMMIT");return out;}catch(error){raw.exec("ROLLBACK");throw error;}});tail=task.catch(()=>{});return task;}};
try{
 result.uuidBefore=await readUuid(true);
 for(const file of (await readdir("drizzle")).filter(f=>/^\d.*\.sql$/.test(f)).sort()){
  raw.exec(await readFile("drizzle/"+file,"utf8"));if(file.startsWith("0000_"))insert(raw,"organizations",{id:"org_tngo",slug:"tngo",name:"TNGO",kind:"platform"});
 }
 raw.exec("CREATE TABLE task10_environment_binding(id INTEGER PRIMARY KEY CHECK(id=1),database_uuid TEXT NOT NULL,native_origin TEXT NOT NULL);CREATE TRIGGER task10_binding_no_update BEFORE UPDATE ON task10_environment_binding BEGIN SELECT RAISE(ABORT,'immutable test binding'); END;CREATE TRIGGER task10_binding_no_delete BEFORE DELETE ON task10_environment_binding BEGIN SELECT RAISE(ABORT,'immutable test binding'); END;");
 raw.prepare("INSERT INTO task10_environment_binding VALUES(1,?,?)").run(UUID,NATIVE);
 const owner={accountUserId:"clerk:user_copyowner",email:"copyowner@fixture.test",provider:"clerk"},customer={accountUserId:"clerk:user_creatorfixture",email:"creator@subscription.test",provider:"clerk"},foreign={accountUserId:"clerk:user_foreign",email:"foreign@fixture.test",provider:"clerk"};
 insert(raw,"organization_memberships",{id:"copy_owner",organization_id:"org_tngo",user_email:owner.email,role:"owner",status:"active"});
 const deps={AsyncLocalStorage,getD1:()=>db,env:{}};
 const modules=["lib/server/crypto.ts","lib/domain/commerce-policy.ts","lib/server/customer-context.ts","lib/server/request.ts","lib/server/stripe-academy.ts","lib/server/stripe-creator-subscription.ts","lib/server/creator-subscription-evidence.ts","lib/server/odoo-bridge-body.ts","lib/server/creator-subscriptions.ts","lib/server/creator-subscription-http.ts","lib/server/creator-native-posting.ts","lib/server/odoo-creator-invoice-source.ts","lib/server/odoo-native-invoice-reader.ts","lib/server/odoo-native-invoices.ts","lib/server/creator-native-subscription-source.ts","lib/server/creator-native-subscription-reader.ts","lib/server/creator-native-subscription-mappings.ts","lib/server/creator-native-subscription-observation.ts","lib/server/creator-test-copy-subscription-reader.ts","lib/server/creator-test-copy-subscription-service.ts","lib/server/creator-test-copy-subscription-transport.ts","lib/server/creator-test-copy-subscription-runtime.ts","lib/server/odoo-binary-value.ts","lib/server/creator-invoice-document-reader.ts","lib/server/creator-invoice-documents.ts","lib/server/creator-invoice-document-http.ts","lib/server/creator-invoice-history-http.ts","lib/server/creator-test-copy-invoice-reader.ts","lib/server/creator-test-copy-invoice-transport.ts","lib/server/creator-test-copy-document-transport.ts","lib/server/creator-test-copy-document-reader.ts","lib/server/creator-test-copy-native-ownership.ts","lib/server/creator-test-copy-native-billing.ts","lib/server/creator-test-copy-application.ts","lib/server/creator-test-copy-http.ts"];
 for(const file of modules)Object.assign(deps,await load(file,deps));
 const authority=async actualDb=>{assert.equal(actualDb,db);const row=raw.prepare("SELECT database_uuid,native_origin FROM task10_environment_binding WHERE id=1").get();assert.equal(row.database_uuid,UUID);assert.equal(row.native_origin,NATIVE);return {applicationDatabaseUuid:row.database_uuid,nativeDatabaseUuid:await readUuid()};};
 const as=(user,callback)=>deps.withCustomerContext({user,clerkSessionPresent:true,canUseOwnerMembership:user===owner},callback);
 await authority(db);
 const ownership=deps.createCreatorTestCopyNativeOwnership({db});
 result.mapping=await as(owner,()=>ownership.provision({accountUserId:customer.accountUserId,expectedRevision:0,requestId:"task10-connected-review-"+run,reason:"Owner-authorized isolated acceptance: fresh native customer64/order26 to existing controlled test identity"}));
 await authority(db);result.checks.push("Durable owner-reviewed native account binding in actual dedicated SQLite; no Stripe source created");
 const dispatch=deps.createCreatorTestCopyHttp({db,origin:APP,getApiKey:readVpsApiKey,fetch:nativeFetch,assertEnvironment:authority,invoiceMappings:{get:async()=>null}});
 const post=()=>new Request(APP+"/api/account/subscription",{method:"POST",headers:{origin:APP,"content-type":"application/json"},body:JSON.stringify({action:"observe_native_billing"})});
 const beforeCalls=result.nativeCalls.length;
 const first=await as(customer,()=>dispatch(post()));result.firstStatus=first.status;const body=await first.json();if(first.status!==200){result.firstError=body;throw Error("FIRST_HTTP_OBSERVATION_FAILED");}assert.equal(body.replayed,false);assert.equal(body.native.accessGranted,false);assert.equal(body.native.invoices.length,2);for(const invoice of body.native.invoices){assert.equal(invoice.paymentState,"not_paid");assert.equal(invoice.residualMinor,10000);}
 result.observation=body;result.actualObservationCalls=result.nativeCalls.length-beforeCalls;result.checks.push("Actual HTTP observation reads real order26/invoices10,14 and commits unpaid paired app receipts");
 const second=await as(customer,()=>dispatch(post()));assert.equal(second.status,200);const replay=await second.json();assert.equal(replay.replayed,true);assert.equal(replay.receiptId,body.receiptId);result.checks.push("Same actual HTTP replay retains one paired observation receipt");
 const response=await as(customer,()=>dispatch(new Request(APP+"/api/account/invoices")));assert.equal(response.status,200);const history=await response.json();assert.equal(history.sourceKind,"odoo_native_unpaid");assert.equal(history.records.length,2);result.history=history;
 for(const row of history.records){assert.equal(row.native.residualMinor,10000);const pdf=await as(customer,()=>dispatch(new Request(APP+"/api/account/invoices/"+row.invoiceId+"/document",{method:"POST",headers:{origin:APP}})));assert.equal(pdf.status,404);assert.equal((await pdf.json()).code,"CREATOR_DOCUMENT_UNAVAILABLE");}
 result.checks.push("Same account invoice history exposes both unpaid native invoices; absent PDF returns honest404");
 const denied=await as(foreign,()=>dispatch(post()));assert.equal(denied.status,403);result.secondAccountStatus=denied.status;result.checks.push("Second controlled account denied by reviewed native ownership");
 result.receiptPairs=raw.prepare("SELECT count(*) n FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json WHERE a.action='creator.copy.native_billing.observed'").get().n;assert.equal(result.receiptPairs,1);
 result.stripeEvents=raw.prepare("SELECT count(*) n FROM creator_subscription_events").get().n;result.stripeSubscriptions=raw.prepare("SELECT count(*) n FROM creator_subscriptions").get().n;result.paidEntitlements=raw.prepare("SELECT count(*) n FROM academy_entitlements").get().n;assert.equal(result.stripeEvents,0);assert.equal(result.stripeSubscriptions,0);assert.equal(result.paidEntitlements,0);
 result.checks.push("Zero fabricated Stripe events/subscriptions and zero paid learning entitlements");
 result.uuidAfter=await readUuid(true);result.integrity=raw.prepare("PRAGMA integrity_check").get().integrity_check;assert.equal(result.integrity,"ok");
 result.moduleSha256=Object.fromEntries(await Promise.all(modules.map(async f=>[f,createHash("sha256").update(await readFile(f)).digest("hex")])));result.status="pass";
}catch(error){result.status="failed";result.error=String(error.code??error.message).replace(/data:text[^ ]+/g,"[compiled module]").slice(0,250);try{result.uuidAfter=await readUuid(true);}catch{result.uuidAfter="verification_failed";}process.exitCode=1;}
finally{raw.close();result.databaseSha256=createHash("sha256").update(await readFile(filename)).digest("hex");const out="docs/testing/evidence/TASK10-FRESH-COPY-20261009/connected-native-unpaid.json";await writeFile(out,JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify({status:result.status,error:result.error,firstError:result.firstError,checks:result.checks,receiptPairs:result.receiptPairs,nativeCalls:result.nativeCalls.length,database:filename,uuidBefore:result.uuidBefore,uuidAfter:result.uuidAfter}));}
