import assert from "node:assert/strict";
import {timingSafeEqual} from "node:crypto";
import {advertisingFixture} from "./advertising-accounting-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function advertisingBridgeFixture(t){
 const f=await advertisingFixture(t),deps={...f.deps,retrieveStripeTestObject:()=>{throw Error("No live provider");}};
 for(const file of ["lib/server/booking-payment-proof.ts","lib/server/advertising-accounting-bridge.ts","lib/server/advertising-accounting-bridge-client.ts","lib/server/advertising-accounting-vps-bridge.ts"])
  Object.assign(deps,await load(file,deps));
 const controls={beforeProof:null,afterObserve:null,observations:[],requests:[],state:null},token="f".repeat(64);
 const stripeRead=async path=>{const hook=controls.beforeProof;controls.beforeProof=null;if(hook)await hook(path);assert.ok(f.stripe.has(path));return structuredClone(f.stripe.get(path));};
 const bridge=deps.createAdvertisingBridgeService({db:f.db,stripeRead});
 const queue=deps.createAdvertisingAccountingService({db:f.db,queueEnabled:true});
 const env={TNGO_ODOO_COMMERCE_TOKEN:token,TNGO_ODOO_CRM_TOKEN:"a".repeat(64),TNGO_ODOO_CATALOG_TOKEN:"b".repeat(64)};
 const routeDeps={...deps,env,getD1:()=>f.db,...await load("lib/server/odoo-bridge-auth.ts",{timingSafeEqual})};
 const ownerRoute=await load("app/api/studio/advertising-accounting/route.ts",routeDeps);
 const sponsorRoute=await load("app/api/account/advertising/route.ts",routeDeps);
 const internalRoute=await load("app/api/internal/odoo/advertising-accounting/route.ts",{
  ...routeDeps,createAdvertisingBridgeService:options=>deps.createAdvertisingBridgeService({...options,stripeRead}),
 });
 const http={ownerGet:ownerRoute.GET,ownerPost:ownerRoute.POST,sponsorGet:sponsorRoute.GET};
 const client=deps.createAdvertisingBridgeClient({origin:"https://tngo.tv",token,fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/advertising-accounting");assert.equal(init.headers.authorization,"Bearer "+token);assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.doesNotMatch(init.body,/fixture_odoo_key|MUST_NOT_LEAK/);
  const body=JSON.parse(init.body);controls.requests.push(body);if(body.operation==="observe")controls.observations.push(body);
  const response=await internalRoute.POST(new Request(url,init));
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  if(response.ok&&body.operation==="observe"&&controls.afterObserve)await controls.afterObserve();
  return response;
 }});
 let tail=Promise.resolve();
 const journal={transaction(fn){const task=tail.then(()=>fn({read:async()=>structuredClone(controls.state),write:async value=>{controls.state=structuredClone(value);}}));tail=task.catch(()=>{});return task;}};
 const vps=deps.createAdvertisingVpsBridge({origin:"https://tngo.tv",client,mappings:{get:async()=>f.control.mapping},journal,getApiKey:async()=>"fixture_odoo_key",nativeFetch:f.nativeFetch});
 const enqueue=()=>f.asOwner(()=>queue.link(f.owner,f.input));
 const state=()=>f.asOwner(()=>queue.ownerDashboard(f.owner));
 return {...f,deps,bridge,queue,http,client,vps,controls,enqueue,queueState:state,journal,env};
}
