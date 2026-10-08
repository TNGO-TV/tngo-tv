import test from "node:test";
import assert from "node:assert/strict";
import {refundSchemaFixture as fixture} from "./support/merchandise-refund-schema-fixture.mjs";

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
