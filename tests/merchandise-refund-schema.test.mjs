import test from "node:test";
import assert from "node:assert/strict";
import {reviewedPaymentFixture} from "./support/merchandise-reviewed-payment-fixture.mjs";
async function fixture(t){
 const f=await reviewedPaymentFixture(t),runtime=await f.make(),processed=await f.processed(runtime);f.review.paid=true;await f.request(runtime,"refresh",processed.operation);
 const sha="a".repeat(64),stamp="2026-10-08T00:00:00.000Z";
 // Deliberately minimal syntactically valid JSON: these tests verify SQL retention
 // and concurrency constraints, not service/native evidence validation.
 const row={id:"merch_refund_"+sha,organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",order_id:f.order.orderId,account_user_id:f.account,source_order_version:f.paidState().version,
  review_json:"{}",review_sha256:sha,source_json:"{}",source_sha256:sha,binding_json:"{}",binding_sha256:sha,request_json:JSON.stringify({requestSha256:sha}),request_sha256:sha,evidence_json:"{}",evidence_sha256:sha,
  reviewed_by_email:f.owner.email,reviewed_by_account_user_id:f.owner.accountUserId,updated_by_email:f.owner.email,updated_by_account_user_id:f.owner.accountUserId,version:1,phase:"reviewed",
  native_refund_transaction_id:null,provider_refund_id:null,provider_status:null,observation_json:null,credit_request_json:null,credit_request_sha256:null,credit_note_id:null,lease_token:null,lease_until:null,created_at:stamp,updated_at:stamp};
 const insert=(patch={})=>{const value={...row,...patch},keys=Object.keys(value);f.raw.prepare("INSERT INTO merchandise_refund_operations("+keys.join(",")+") VALUES("+keys.map(()=>"?").join(",")+")").run(...Object.values(value));};
 const read=()=>f.raw.prepare("SELECT * FROM merchandise_refund_operations WHERE id=?").get(row.id);
 const update=patch=>{const value={...patch,version:read().version+1};f.raw.prepare("UPDATE merchandise_refund_operations SET "+Object.keys(value).map(k=>k+"=?").join(",")+" WHERE id=?").run(...Object.values(value),row.id);};
 return {...f,row,insert,read,update,sha};
}
test("SQL permits only one unresolved intent for the scoped paid order and retains original identity",async t=>{
 const f=await fixture(t);f.insert();
 assert.throws(()=>f.insert({id:"merch_refund_"+"b".repeat(64)}));
 for(const patch of [{account_user_id:"clerk:user_other"},{source_json:'{"changed":true}'},{request_sha256:"c".repeat(64)},{reviewed_by_account_user_id:"clerk:user_other"},{mode:"live"}])assert.throws(()=>f.update(patch));
 assert.throws(()=>f.raw.prepare("DELETE FROM merchandise_refund_operations WHERE id=?").run(f.row.id));
 assert.equal(f.read().version,1);
});
test("SQL requires initial reviewed source, ordered phases, retained native child and complete lease pairs",async t=>{
 const f=await fixture(t);
 for(const patch of [{source_order_version:999},{version:2},{phase:"native_claimed",native_refund_transaction_id:702},{credit_note_id:901},{lease_token:"x".repeat(36),lease_until:1}])assert.throws(()=>f.insert(patch));
 f.insert();assert.throws(()=>f.update({lease_token:"x".repeat(36)}));
 assert.throws(()=>f.update({phase:"provider_observed",native_refund_transaction_id:702,provider_refund_id:"re_fixture",provider_status:"succeeded",observation_json:"{}"}));
 f.update({phase:"native_claimed",native_refund_transaction_id:702});
 assert.throws(()=>f.update({native_refund_transaction_id:703}));assert.throws(()=>f.update({phase:"reviewed",native_refund_transaction_id:null}));
 assert.equal(f.read().phase,"native_claimed");
});
test("accounting entry requires exact credit binding and succeeded status while late failures remain recordable",async t=>{
 const f=await fixture(t);f.insert();f.update({phase:"native_claimed",native_refund_transaction_id:702});
 f.update({phase:"provider_observed",provider_refund_id:"re_fixture",provider_status:"pending",observation_json:"{}"});
 assert.throws(()=>f.update({phase:"accounting_verified"}));
 const credit={credit_request_json:'{"review":"synthetic"}',credit_request_sha256:f.sha,credit_note_id:901};
 assert.throws(()=>f.update({phase:"accounting_verified",...credit}));
 f.update({phase:"accounting_verified",provider_status:"succeeded",...credit});
 f.insert({id:"merch_refund_"+"b".repeat(64)});
 // A later intent must not prevent recording failure of an earlier provider refund.
 f.update({provider_status:"failed",observation_json:'{"status":"failed"}'});
 assert.equal(f.read().provider_status,"failed");
 assert.throws(()=>f.update({provider_refund_id:"re_different"}));assert.throws(()=>f.update({credit_note_id:902}));assert.throws(()=>f.update({credit_request_json:'{"review":"changed"}'}));
});
