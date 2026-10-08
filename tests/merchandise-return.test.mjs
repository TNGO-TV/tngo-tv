import test from "node:test";
import assert from "node:assert/strict";
import {load} from "./helpers/studios-fixture.mjs";
const {merchandiseReturnRedirect}=await load("worker/merchandise-return.ts");
const path="/shop/orders/merch_"+"a".repeat(64);
test("provider return identifiers are discarded before page or authentication handling",()=>{
 for(const origin of ["https://tngo.tv","https://testing.example.test"])for(const method of ["GET","HEAD"]){
  const request=new Request(origin+path+"?payment_intent_client_secret=pi_fixture_secret_synthetic&payment_intent=pi_forged&redirect_status=succeeded&return_url=https://foreign.test",{method});
  const response=merchandiseReturnRedirect(request);assert.equal(response.status,303);assert.equal(response.headers.get("location"),path);assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(response.headers.get("referrer-policy"),"no-referrer");
  assert.doesNotMatch(JSON.stringify([...response.headers]),/secret|pi_forged|succeeded|foreign/);assert.equal(merchandiseReturnRedirect(new Request(origin+response.headers.get("location"))),null);
 }
});
test("return handling neither accepts provider mutations nor redirects unrelated paths",()=>{
 assert.equal(merchandiseReturnRedirect(new Request("https://tngo.tv"+path+"?payment_intent=pi_x",{method:"POST",body:"private"})).status,405);
 for(const url of ["https://tngo.tv/shop/cart?payment_intent=pi_x","https://tngo.tv/api/account/merchandise/orders/merch_bad?redirect_status=succeeded","https://tngo.tv"+path,"https://tngo.tv"+path+"?view=invoice"]){assert.equal(merchandiseReturnRedirect(new Request(url)),null);}
});
