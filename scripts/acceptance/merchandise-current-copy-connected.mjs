
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {AsyncLocalStorage} from "node:async_hooks";
import {readFile,readdir,mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {load,insert} from "../../tests/helpers/studios-fixture.mjs";
import {readVpsApiKey} from "../../integrations/odoo-candidate/catalog-service/file-store.js";
const UUID="7b5caf59-f1b2-4360-ad45-d40e02741794",NATIVE="https://tngo-tv-test-12102026.odoo.com",APP="https://tngo-tv-testing.zenas-capetown.chatgpt.site";
const fixtureReceipt=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-fixture.json","utf8"));
const installed=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-install.json","utf8"));
assert.equal(fixtureReceipt.outcome,"prepared_private");assert.equal(installed.outcome,"installed_verified");
for(const receipt of [fixtureReceipt,installed]){assert.equal(receipt.uuid,UUID);assert.equal(receipt.origin,NATIVE);}
const fixture=fixtureReceipt.fixture,descriptor=installed.descriptor;
const run=new Date().toISOString().replace(/[^0-9]/g,""),resumed=process.argv[2],dir=resumed?resolve(resumed):resolve(".sites-runtime/task12-current-copy-connected-"+run);
assert.ok(dir.startsWith(resolve(".sites-runtime")+"/task12-current-copy-connected-"));
await mkdir(dir,{recursive:true,mode:0o700});
const result=resumed?JSON.parse(await readFile(resolve(dir,"connected.json"),"utf8")):{recordedAt:new Date().toISOString(),uuid:UUID,nativeOrigin:NATIVE,applicationOrigin:APP,authentication:"Controlled existing acceptance Clerk identities, no external login/user creation",fixture,descriptor,checks:[],http:[],nativeCalls:[],status:"running",publicationChanges:false,paymentsEnabled:false};
if(resumed){assert.equal(result.uuid,UUID);assert.equal(result.nativeOrigin,NATIVE);assert.equal(result.status,"failed");assert.equal(result.confirmed?.status,"quoted");await writeFile(resolve(dir,"connected-initial.json"),JSON.stringify(result,null,2)+"\n",{flag:"wx",mode:0o600});result.resumedReadOnlyAt=new Date().toISOString();delete result.error;}
result.fixtureReceiptSha256=createHash("sha256").update(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-fixture.json")).digest("hex");
result.installReceiptSha256=createHash("sha256").update(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-install.json")).digest("hex");
const output=resolve(dir,"connected.json"),persist=()=>writeFile(output,JSON.stringify(result,null,2)+"\n",{mode:0o600});
const filename=resolve(dir,"app.sqlite");let raw=new DatabaseSync(filename);result.applicationDatabase=filename;raw.exec("PRAGMA foreign_keys=ON");
const account="clerk:user_merchA",other="clerk:user_merchB",context={allowed_company_ids:[1],website_id:1,active_test:false};
const sha=v=>createHash("sha256").update(v).digest("hex");
let uuidTime=0;async function uuid(force=false){
 if(!force&&Date.now()-uuidTime<500)return UUID;
 const key=await readVpsApiKey(),url=NATIVE+"/json/2/ir.config_parameter/get_param";
 await new Promise(resolve=>setTimeout(resolve,250));
 const response=await fetch(url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({key:"database.uuid",context}),redirect:"error",credentials:"omit",signal:AbortSignal.timeout(15000)});
 result.nativeCalls.push({model:"ir.config_parameter",method:"get_param",status:response.status});
 assert.equal(response.status,200);assert.equal(response.url,url);assert.equal(await response.json(),UUID);uuidTime=Date.now();return UUID;
}
let tail=Promise.resolve();class Statement{
 constructor(sql,args=[]){this.sql=sql;this.args=args;}bind(...args){return new Statement(this.sql,args);}
 async first(){return raw.prepare(this.sql).get(...this.args)??null;}async all(){return {results:raw.prepare(this.sql).all(...this.args)};}
 async run(){if(this.sql.trimStart().startsWith("SELECT")){raw.prepare(this.sql).all(...this.args);return {success:true,meta:{changes:0}};}return {success:true,meta:{changes:Number(raw.prepare(this.sql).run(...this.args).changes)}};}
}
const db={prepare:sql=>new Statement(sql),batch(statements){const task=tail.then(async()=>{raw.exec("BEGIN IMMEDIATE");try{const out=[];for(const s of statements)out.push(await s.run());raw.exec("COMMIT");return out;}catch(e){raw.exec("ROLLBACK");throw e;}});tail=task.catch(()=>{});return task;}};
let deps;const fixtureText=JSON.stringify(fixture),bindingSha=sha(JSON.stringify([UUID,account,fixture]));
async function authority(){
 const row=raw.prepare("SELECT * FROM task12_binding WHERE id=1").get();
 assert.equal(row.database_uuid,UUID);assert.equal(row.account_user_id,account);assert.equal(row.fixture_json,fixtureText);assert.equal(row.receipt_sha256,bindingSha);
 assert.equal(deps.getCustomerContext()?.user?.accountUserId,account);return uuid();
}
async function nativeFetch(url,init){
 assert.equal(new URL(url).origin,NATIVE);await authority();
 await new Promise(resolve=>setTimeout(resolve,250));
 const response=await fetch(url,init);result.nativeCalls.push({path:new URL(url).pathname,status:response.status});
 await authority();return response;
}
try{
 result.uuidBefore=await uuid(true);
 if(!resumed){
 for(const file of (await readdir("drizzle")).filter(f=>/^\d.*\.sql$/.test(f)).sort()){
  raw.exec(await readFile("drizzle/"+file,"utf8"));if(file.startsWith("0000_"))insert(raw,"organizations",{id:"org_tngo",slug:"tngo",name:"TNGo",kind:"platform"});
 }
 raw.exec("CREATE TABLE task12_binding(id INTEGER PRIMARY KEY CHECK(id=1),database_uuid TEXT NOT NULL,account_user_id TEXT NOT NULL,fixture_json TEXT NOT NULL,receipt_sha256 TEXT NOT NULL);CREATE TRIGGER task12_binding_no_update BEFORE UPDATE ON task12_binding BEGIN SELECT RAISE(ABORT,'immutable copy binding'); END;CREATE TRIGGER task12_binding_no_delete BEFORE DELETE ON task12_binding BEGIN SELECT RAISE(ABORT,'immutable copy binding'); END;");
 raw.prepare("INSERT INTO task12_binding VALUES(1,?,?,?,?)").run(UUID,account,fixtureText,bindingSha);
 const payload=JSON.stringify({databaseUuid:UUID,accountUserId:account,fixture,receiptSha256:bindingSha,review:"Owner-authorized private-copy acceptance fixture"});
 insert(raw,"audit_events",{id:"task12_private_fixture_binding",organization_id:"org_tngo",actor_email:"owner@fixture.test",action:"merchandise.copy.fixture.reviewed",entity_type:"merchandise_private_fixture",entity_id:account,request_id:bindingSha,payload_json:payload});
 insert(raw,"outbox_events",{id:"task12_private_fixture_binding",organization_id:"org_tngo",topic:"tngo.merchandise.copy.fixture.inactive",aggregate_type:"merchandise_private_fixture",aggregate_id:account,payload_json:payload,available_at:new Date().toISOString()});
 }
 deps={AsyncLocalStorage,getD1:()=>assert.fail("Global storage forbidden"),resolveMerchandiseLines:()=>assert.fail("Global catalogue forbidden")};
 const modules=["lib/domain/commerce-policy.ts","lib/domain/merchandise.ts","lib/server/crypto.ts","lib/server/customer-context.ts","lib/server/request.ts","lib/server/odoo-bridge-body.ts","lib/server/merchandise-payment-proof.ts","lib/server/odoo-binary-value.ts","lib/server/odoo-online-merchandise-checkout.ts","lib/server/odoo-online-merchandise-processing.ts","lib/server/odoo-online-merchandise-refund.ts","lib/server/odoo-online-merchandise-credit.ts","lib/server/odoo-online-merchandise-delivery.ts","lib/server/odoo-merchandise-json2.ts","lib/server/odoo-merchandise-native.ts","lib/server/merchandise-shipping.ts","lib/server/merchandise-commerce.ts","lib/server/merchandise-http.ts","lib/server/merchandise-customer-routes.ts"];
 for(const file of modules)Object.assign(deps,await load(file,deps));
 const user={accountUserId:account,email:"merchA@fixture.test",provider:"clerk"},foreign={accountUserId:other,email:"merchB@fixture.test",provider:"clerk"};
 const as=(who,callback)=>deps.withCustomerContext({user:who,clerkSessionPresent:true,canUseOwnerMembership:false},callback);
 const rpc=deps.createOdooCurrentTestCopyMerchandiseJson2({getApiKey:readVpsApiKey,fetch:nativeFetch,onlineDelivery:descriptor,timeoutMs:15000});
 const confirm=deps.createOdooCurrentPrivateCopyDeliveryBridge(rpc,descriptor);
 const gateway=deps.createOdooCurrentPrivateCopyMerchandiseGateway({rpc,checkoutOrigins:[],confirmTestDelivery:confirm,customer:async who=>who===account?{accountUserId:who,companyId:1,websiteId:1,partnerId:fixture.partnerId,shippingPartnerId:fixture.shippingPartnerId,pricelistId:fixture.pricelistId,currency:"USD"}:null},fixture,authority);
 let source;
 await as(user,async()=>{
  const [product]=await rpc("product.product","read",{ids:[fixture.productId],fields:["company_id","website_id","website_published","active","sale_ok","write_date","free_qty"],context:{allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true}});
  assert.equal(product.website_published,false);assert.ok(product.free_qty>=2);
  source={storefront:"creator:private-copy",storefrontKey:"private-copy-product",productId:fixture.productId,channelId:"private-copy-acceptance",title:"Private copy delivery product",kind:"creator_merchandise",revision:new Date(product.write_date.replace(" ","T")+"Z").toISOString(),unitPriceMinor:2500,currency:"USD"};
 });
 const resolveLines=async lines=>{await authority();return lines.map(line=>{assert.equal(line.storefront,source.storefront);assert.equal(line.storefrontKey,source.storefrontKey);return {...source,...line};});};
 const commerce=deps.createMerchandiseCommerce({db,gateway,resolve:resolveLines,paymentConfigured:false});
 const routes=deps.createMerchandiseCustomerRoutes(deps.createMerchandiseHttp(async(bound,origin)=>{
  if(deps.getCustomerContext()?.user?.accountUserId!==account)throw new deps.CommerceError("PRIVATE_COPY_ACCOUNT_REQUIRED",403);
  assert.equal(bound,db);assert.equal(origin,APP);await authority();return {origin:APP,commerce};
 },()=>db));
 const request=(path,body,method=body===undefined?"GET":"POST")=>new Request(APP+path,{method,headers:{origin:APP,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 async function call(route,req,orderId){
  const response=await as(user,()=>route(req,...(orderId?[{params:Promise.resolve({orderId})}]:[])));
  const body=await response.json();result.http.push({path:new URL(req.url).pathname,method:req.method,status:response.status,code:body.code});await persist();
  assert.equal(response.status,200,JSON.stringify(body));return body;
 }
 let order;
 if(resumed){order=result.confirmed;}
 else{
 let cart=await call(routes.cart.GET,request("/api/account/merchandise/cart"));
 cart=await call(routes.cart.PUT,request("/api/account/merchandise/cart",{accountScope:cart.accountScope,expectedVersion:cart.version,lines:[{storefront:source.storefront,storefrontKey:source.storefrontKey,quantity:2}]},"PUT"));
 order=await call(routes.orders.POST,request("/api/account/merchandise/orders",{accountScope:cart.accountScope,expectedCartVersion:cart.version,idempotencyKey:"private-connected-"+run}));
 result.orderId=order.orderId;result.prepared=order;assert.equal(order.status,"awaiting_delivery");result.checks.push("Shared HTTP cart and prepare created real private native draft; durable app order and shipping receipts");await persist();
 const orderPath="/api/account/merchandise/orders/"+order.orderId;
 const body=(action,extra={})=>({action,accountScope:order.accountScope,expectedVersion:order.version,expectedShippingVersion:order.delivery.version,...extra});
 let options=await call(routes.order.POST,request(orderPath,body("delivery_options")),order.orderId);assert.equal(options.choices.length,1);order=options.order;
 order=await call(routes.order.POST,request(orderPath,body("delivery_rate",{carrierKey:options.choices[0].key})),order.orderId);assert.equal(order.status,"rate_ready");result.rate=order.delivery.rate;await persist();
 order=await call(routes.order.POST,request(orderPath,body("delivery_confirm")),order.orderId);assert.equal(order.status,"quoted");assert.equal(order.delivery.state,"applied");assert.equal(order.paymentConfigured,false);assert.equal(order.paymentVerified,false);assert.equal(order.totals.subtotalMinor,5000);result.confirmed=order;result.checks.push("Shared HTTP rate and confirmation executed actual fixed-copy action and persisted delivery receipt");await persist();
 }
 const orderPath="/api/account/merchandise/orders/"+order.orderId;
 const body=(action,extra={})=>({action,accountScope:order.accountScope,expectedVersion:order.version,expectedShippingVersion:order.delivery.version,...extra});
 const before=result.nativeCalls.filter(c=>c.path==="/json/2/ir.actions.server/run").length;
 const duplicate=await as(user,()=>routes.order.POST(request(orderPath,body("delivery_confirm")),{params:Promise.resolve({orderId:order.orderId})}));
 assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).code,"DELIVERY_CHANGED");
 raw.close();raw=new DatabaseSync(filename);raw.exec("PRAGMA foreign_keys=ON");
 result.databaseReopened=true;
 const replay=await call(routes.order.GET,request(orderPath),order.orderId);assert.equal(replay.status,"quoted");
 assert.equal(result.nativeCalls.filter(c=>c.path==="/json/2/ir.actions.server/run").length,before);result.checks.push("Repeated applied confirmation refused; shared HTTP read after SQLite close/reopen retained quote without repeating native action");
 const unsigned=await routes.order.GET(request(orderPath),{params:Promise.resolve({orderId:order.orderId})});assert.equal(unsigned.status,401);result.unauthenticatedStatus=unsigned.status;
 const denied=await as(foreign,()=>routes.order.GET(request(orderPath),{params:Promise.resolve({orderId:order.orderId})}));assert.equal(denied.status,403);result.secondAccountStatus=denied.status;
 result.paymentOperations=raw.prepare("SELECT count(*) n FROM merchandise_payment_operations").get().n;assert.equal(result.paymentOperations,0);
 result.nativeOrderId=JSON.parse(raw.prepare("SELECT native_json FROM merchandise_orders WHERE id=?").get(order.orderId).native_json).nativeOrderId;
 result.orderEvents=raw.prepare("SELECT count(*) n FROM merchandise_order_events").get().n;result.shippingEvents=raw.prepare("SELECT count(*) n FROM merchandise_shipping_events").get().n;
 result.uuidAfter=await uuid(true);result.integrity=raw.prepare("PRAGMA integrity_check").get().integrity_check;assert.equal(result.integrity,"ok");
 result.moduleSha256=Object.fromEntries(await Promise.all(modules.map(async file=>[file,sha(await readFile(file))])));
 result.status="pass";
}catch(e){result.status="failed";result.error=String(e.code??e.message).replace(/data:text\S+/g,"[compiled module]").slice(0,400);process.exitCode=1;}
finally{raw.close();result.databaseSha256=sha(await readFile(filename));await persist();console.log(JSON.stringify({status:result.status,error:result.error,checks:result.checks,orderId:result.orderId,nativeOrderId:result.nativeOrderId,receipt:output,nativeCalls:result.nativeCalls.length}));}
