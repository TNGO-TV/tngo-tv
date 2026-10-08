import assert from "node:assert/strict";
import test from "node:test";
import {load} from "./helpers/studios-fixture.mjs";
const deps=await load("lib/domain/commerce-policy.ts");
const {createOdooAdvertisingTransport}=await load("lib/server/odoo-advertising-transport.ts",deps);
const base={model:"payment.transaction",method:"search_read",args:{domain:[["company_id","=",1],["partner_id","=",401],["sale_order_ids","in",[101]]],fields:["id","state"],limit:101,order:"id asc",context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
for(const [name,change]of [
 ["native write",v=>v.method="create"],["unknown model",v=>v.model="res.users"],["unbounded search",v=>delete v.args.limit],
 ["wrong company",v=>v.args.domain[0][2]=2],["wrong site",v=>v.args.context.website_id=2],["wildcard order",v=>v.args.domain[2][2]=[101,102]],
 ["unrestricted search",v=>v.args.domain=[]],["secret field",v=>v.args.fields=["id","api_key"]],["untrusted context",v=>v.args.context.lang="x"],
 ["arbitrary domain",v=>v.args.domain.push(["state","=","done"])]
])test("closed native transport rejects "+name+" before credential access",async()=>{
 const v=structuredClone(base);change(v);let keys=0;
 const send=createOdooAdvertisingTransport({getApiKey:async()=>{keys++;return"must-not-load";},fetch:()=>assert.fail("No network allowed")});
 await assert.rejects(send(v),/READ_NOT_ALLOWED/);assert.equal(keys,0);
});
test("bounded read retries only twice and redacts provider errors",async()=>{
 let count=0;const send=createOdooAdvertisingTransport({getApiKey:async()=>"fixture",fetch:async()=>{count++;return new Response("private upstream response",{status:503});}});
 await assert.rejects(send(base),/READ_UNAVAILABLE/);assert.equal(count,2);
});
test("redirect and oversized native response fail closed",async()=>{
 const response=new Response("[]",{headers:{"content-type":"application/json","content-length":"999999"}});
 const send=createOdooAdvertisingTransport({getApiKey:async()=>"fixture",fetch:async()=>response});
 await assert.rejects(send(base),/TOO_LARGE/);
 const redirected=new Response("[]",{headers:{"content-type":"application/json"}});Object.defineProperty(redirected,"redirected",{value:true});
 await assert.rejects(createOdooAdvertisingTransport({getApiKey:async()=>"fixture",fetch:async()=>redirected})(base),/REDIRECT_REJECTED/);
});
test("duplicate/missing/extra fields are rejected in native read result",async()=>{
 for(const response of [[{id:1}], [{id:1,state:"done",unexpected:"private"}], [{id:1,state:"done"},{id:1,state:"done"}]]){
  const send=createOdooAdvertisingTransport({getApiKey:async()=>"fixture",fetch:async()=>Response.json(response)});
  await assert.rejects(send(base),/RESPONSE_INVALID/);
 }
});
test("decimal conversion rejects silent rounding and exponent money",async()=>{
 const d=await load("lib/domain/advertising-accounting.ts",deps);
 for(const v of ["1.001","1e2",-1,NaN,Infinity,"001","90071992547410"])assert.throws(()=>d.advertisingMinor(v));
 assert.equal(d.advertisingMinor("123.45"),12345);
});
