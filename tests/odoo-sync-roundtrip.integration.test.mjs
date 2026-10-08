import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { routingFixture } from '../integrations/odoo-candidate/test-support/routing.js';
import { createReliableEnquiryPass,createFailureReporter,loadOdooFoundation,main } from '../scripts/odoo-enquiry-runner.mjs';
import { createCommittedEnquirySource } from '../lib/server/odoo-enquiry-source/index.js';
import { createTngoEnquiryFixture,loadTngoTestModule as load,testCrypto,testRequest,testDomain,testRouting } from './helpers/tngo-enquiry-fixture.mjs';

const directory=process.env.TNGO_ODOO_FOUNDATION_DIR??fileURLToPath(new URL('../integrations/odoo-candidate/',import.meta.url));
const explicit=Object.hasOwn(process.env,'TNGO_ODOO_FOUNDATION_DIR');
const foundation=explicit||existsSync(directory)?await loadOdooFoundation(directory):null;
const options={skip:!foundation&&'Set TNGO_ODOO_FOUNDATION_DIR to require the existing VPS foundation.'};
const token='a'.repeat(64),origin='https://tngo.tv';

async function fixture(t){
 const f=await createTngoEnquiryFixture(t);
 const auth=await load('lib/server/odoo-bridge-auth.ts',{timingSafeEqual});
 const body=await load('lib/server/odoo-bridge-body.ts');
 const delivery=await load('lib/server/odoo-enquiry-delivery.ts',{createCommittedEnquirySource,...testCrypto,...testDomain});
 const reconciliation=await load('lib/server/odoo-enquiry-reconciliation.ts',{createCommittedEnquirySource,...testCrypto,...testDomain});
 const env={...f.env,TNGO_ODOO_CRM_TOKEN:token};
 const route=await load('app/api/internal/odoo/enquiries/route.ts',{env,...auth,...body,...delivery,...reconciliation,...testRouting,apiError:testRequest.apiError,
  getD1:()=>({withSession:()=>f.db})});
 f.raw.exec("CREATE TABLE test_crm_journal (id TEXT PRIMARY KEY,payload TEXT NOT NULL)");
 let locked=false;const journal={async withLock(operation){assert.equal(locked,false);locked=true;try{return await operation({
  read:async key=>{const row=f.raw.prepare("SELECT payload FROM test_crm_journal WHERE id=?").get(key);return row?JSON.parse(row.payload):null;},
  write:async(key,value)=>{f.raw.prepare("INSERT INTO test_crm_journal VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(key,JSON.stringify(value));}
 });}finally{locked=false;}}};
 const state={creates:0,dropCreate:false,dropAckBefore:false,dropAckAfter:false,foreignCompany:false,reports:[],references:[],destinations:[]},leads=[];
 const appFetch=async(url,init)=>{
  assert.equal(url,origin+'/api/internal/odoo/enquiries');const value=JSON.parse(init.body);
  if(value.operation==='ack'&&state.dropAckBefore){state.dropAckBefore=false;throw Error('synthetic connection failure before acknowledgement');}
  const response=await route.POST(new Request(url,init));
  if(value.operation==='report-failure')state.reports.push({request:value,status:response.status,body:await response.clone().json()});
  if(value.operation==='ack'&&state.dropAckAfter){state.dropAckAfter=false;assert.equal(response.status,200);throw Error('synthetic lost response after durable acknowledgement');}
  return response;
 };
 const appClient=foundation.client.createBridgeClient({origin,enquiriesToken:token,routing:routingFixture,fetch:appFetch});
 const odooClient=foundation.crmClient.createCrmClient({apiKey:'inert-test-value-only',routing:routingFixture,fetch:async(url,init)=>{
  assert.equal(init.redirect,'manual');const body=JSON.parse(init.body);assert.deepEqual(body.context.allowed_company_ids,[1]);
  if(url.endsWith('/res.company/search_read'))return Response.json([{id:1}]);
  if(url.endsWith('/crm.team/search_read'))return Response.json(body.domain[0][2].map(id=>({id,company_id:[1,'Synthetic Company'],active:true})));
  if(url.endsWith('/crm.stage/search_read'))return Response.json(body.domain[0][2].map(id=>({id,team_ids:[routingFixture.routes.find(route=>route.stageId===id).teamId],is_won:false})));
  assert.equal(locked,true);
  if(url.endsWith('/search_read'))return Response.json(leads.filter(row=>row.x_tngo_enquiry_ref===body.domain.find(term=>term[0]==='x_tngo_enquiry_ref')[2]).map(row=>({...row,company_id:[state.foreignCompany?2:1,'Synthetic Company']})));
  assert.equal(url,'https://tngo-tv.odoo.com/json/2/crm.lead/create');const record=body.vals_list[0];assert.equal(record.company_id,1);
  state.creates++;state.references.push(record.x_tngo_enquiry_ref);state.destinations.push([record.team_id,record.stage_id]);
  leads.push({id:700+state.creates,company_id:[1,'Synthetic Company'],team_id:[record.team_id,'Synthetic Team'],x_tngo_enquiry_ref:record.x_tngo_enquiry_ref,x_tngo_enquiry_hash:record.x_tngo_enquiry_hash});
  if(state.dropCreate){state.dropCreate=false;throw Error('synthetic timeout after Odoo commit');}
  return Response.json([700+state.creates]);
 }});
 const runner=createReliableEnquiryPass({bridgeFactory:foundation.bridge.createEnquiryBridge,routing:routingFixture,client:appClient,crmStore:journal,odooClient,
  reportFailure:createFailureReporter({origin,token,fetch:appFetch})});
 const due=()=>f.raw.exec("UPDATE outbox_events SET available_at='2000-01-01T00:00:00.000Z' WHERE topic='tngo.enquiry.export'");
 const health=()=>delivery.getOdooEnquiryQueueHealth(f.db,f.allowedRouteIds);
 const direct=body=>route.POST(new Request(origin+'/api/internal/odoo/enquiries',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)}));
 return {...f,runner,state,health,due,direct,delivery};
}

test('current app, preserved bridge and real local journal complete one stable-ID fake-Odoo roundtrip',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);
 assert.equal((await f.runner.run()).acknowledged,1);assert.equal((await f.runner.run()).acknowledged,0);assert.equal(f.state.creates,1);
 const event=f.raw.prepare("SELECT aggregate_id,processed_at FROM outbox_events WHERE topic='tngo.enquiry.export'").get();
 assert.equal(f.state.references[0],'org_tngo:enquiry:'+event.aggregate_id);assert.ok(event.processed_at);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM test_crm_journal").get().n,1);
 const journal=f.raw.prepare("SELECT payload FROM test_crm_journal").get().payload;
 assert.equal(JSON.parse(journal).status,'complete');assert.doesNotMatch(journal,/Synthetic Person|synthetic@example|Bearer|inert-test-value/);
});
test('a remote durable create followed by transport loss is visibly deferred and reconciles without duplicate lead',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);f.state.dropCreate=true;
 const first=await f.runner.run();assert.equal(first.ok,false);assert.equal(first.phase,'export');assert.equal(first.failureRecorded,true);assert.equal(first.retryable,true);
 assert.equal(f.state.creates,1);assert.equal(JSON.parse(f.raw.prepare("SELECT payload FROM test_crm_journal").get().payload).status,'creating');
 const health=await f.health();assert.equal(health.pendingEligible,0);assert.equal(health.deliveryFailure.attempts,1);assert.ok(health.deliveryFailure.nextRetryAt);
 assert.equal((await f.runner.run()).acknowledged,0);assert.equal(f.state.creates,1);
 f.due();const next=await f.runner.run();assert.equal(next.ok,true);assert.equal(next.reconciled,1);assert.equal(f.state.creates,1);
 assert.deepEqual(await f.health(),{pendingEligible:0,held:0});assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.enquiry.delivered'").get().n,1);
});
test('acknowledgement failure is separate from successful remote creation and preserves the existing CRM journal',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);f.state.dropAckBefore=true;
 const first=await f.runner.run();assert.equal(first.ok,false);assert.equal(first.phase,'acknowledgement');assert.equal(first.failureRecorded,true);assert.equal(f.state.creates,1);
 assert.equal(JSON.parse(f.raw.prepare("SELECT payload FROM test_crm_journal").get().payload).status,'complete');
 f.due();assert.equal((await f.runner.run()).reconciled,1);assert.equal(f.state.creates,1);
});
test('a committed acknowledgement with lost response is read back as success rather than falsely recorded as failure',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);f.state.dropAckAfter=true;
 assert.deepEqual(await f.runner.run(),{ok:true,code:'ACKNOWLEDGEMENT_RECONCILED',acknowledged:1});assert.equal(f.state.creates,1);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE action='odoo.enquiry.delivery_failed'").get().n,0);
});
test('failure receipts replay once, conflict on altered attempt and cannot target foreign tenant or disclose raw exceptions',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);f.state.dropAckBefore=true;await f.runner.run();
 const saved=f.state.reports[0];assert.equal(saved.status,200);
 const duplicate=await f.direct(saved.request);assert.equal(duplicate.status,200);assert.equal((await duplicate.json()).replayed,true);
 assert.equal(f.raw.prepare("SELECT attempts FROM outbox_events WHERE topic='tngo.enquiry.export'").get().attempts,1);
 assert.equal((await f.direct({...saved.request,phase:'export'})).status,409);
 assert.equal((await f.direct({...saved.request,attemptId:'new-attempt',code:'Authorization: secret-token'})).status,400);
 f.raw.exec("INSERT INTO organizations(id,slug,name,kind) VALUES('org_other','other','Other','platform')");
 const foreign='outbox_tngo_enquiry_foreign';
 f.raw.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_other','tngo.enquiry.export','brand_enquiry','brand_enquiry_foreign',?,?)")
  .run(foreign,JSON.stringify({id:'brand_enquiry_foreign',version:1}),new Date().toISOString());
 assert.equal((await f.direct({...saved.request,eventId:foreign,attemptId:'foreign-attempt'})).status,409);
 assert.doesNotMatch(JSON.stringify(await f.health()),/eventId|enquiryId|replyEmail|Bearer|synthetic@example|secret-token/);
});
test('foreign-company or conflicting existing remote lead cannot acknowledge or trigger replacement create',options,async t=>{
 const f=await fixture(t);assert.equal((await f.post()).status,201);f.state.dropAckBefore=true;await f.runner.run();
 f.state.foreignCompany=true;f.due();const result=await f.runner.run();assert.equal(result.ok,false);assert.equal(f.state.creates,1);
 assert.equal(f.raw.prepare("SELECT processed_at FROM outbox_events WHERE topic='tngo.enquiry.export'").get().processed_at,null);
});
test('foundation path is explicit and secrets cannot be passed as CLI arguments',async()=>{
 await assert.rejects(loadOdooFoundation('relative/path'),{code:'CONFIGURATION_ERROR'});
 const rows=[];assert.equal(await main(['run','--foundation-dir','/unused','--origin',origin,'--api-key','do-not-log'],{output:x=>rows.push(x),foundationLoader:()=>assert.fail('invalid CLI reached foundation')}),1);
 assert.deepEqual(rows,[{ok:false,code:'CONFIGURATION_ERROR'}]);
});
test('failure reporter cancels stalled bodies and rejects redirects and oversized response bodies',async()=>{
 let cancelled=0;
 const input={eventId:'outbox_tngo_enquiry_fixture',expectedVersion:1,attemptId:'attempt_fixture',phase:'export',code:'TIMEOUT'};
 const stalled=createFailureReporter({origin,token,timeoutMs:5,fetch:async()=>new Response(new ReadableStream({pull(){},cancel(){cancelled++;}}),{headers:{'content-type':'application/json'}})});
 await assert.rejects(stalled(input),{code:'TIMEOUT'});assert.equal(cancelled,1);
 for(const response of [new Response('{}',{status:302,headers:{location:'https://wrong.invalid','content-type':'application/json'}}),new Response('x'.repeat(17000),{headers:{'content-type':'application/json'}})]){
  await assert.rejects(createFailureReporter({origin,token,fetch:async()=>response})(input),{code:'INVALID_RESPONSE'});
 }
});

test('failure reporter cannot be turned into an arbitrary bridge operation',async()=>{
 const reporter=createFailureReporter({origin,token,fetch:()=>assert.fail('invalid report reached transport')});
 await assert.rejects(reporter({eventId:'outbox_tngo_enquiry_fixture',expectedVersion:1,attemptId:'attempt_fixture',phase:'export',code:'TIMEOUT',operation:'ack'}),{code:'CONFIGURATION_ERROR'});
 await assert.rejects(reporter({}),{code:'CONFIGURATION_ERROR'});
});

test('Creator, teaching, advertising and brand intakes reach their verified native routes using stable independent IDs',options,async t=>{
 const f=await fixture(t);
 for(const intent of ['creator','teaching','advertising','brand'])assert.equal((await f.post({intent,replyEmail:intent+'@example.invalid'},'synthetic-route-key-'+intent)).status,201);
 const result=await f.runner.run();assert.equal(result.acknowledged,4);assert.equal(result.created,4);assert.equal(f.state.creates,4);
 assert.equal(new Set(f.state.references).size,4);
 assert.deepEqual(f.state.destinations.map(pair=>pair.join(':')).sort(),routingFixture.routes.map(route=>[route.teamId,route.stageId].join(':')).sort());
 assert.equal((await f.runner.run()).acknowledged,0);assert.equal(f.state.creates,4);
});
