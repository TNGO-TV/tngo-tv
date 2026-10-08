import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {refundOperationFixture} from "./support/merchandise-refund-operation-fixture.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex");
async function fixture(t){
 const f=await refundOperationFixture(t);let op=await f.beginRefund();op=await f.advanceRefund(op);op=await f.advanceRefund(op);
 const parent=f.refundRow(),request={refund:JSON.parse(parent.request_json),expected:{refundTransactionId:parent.native_refund_transaction_id,refundId:parent.provider_refund_id,paymentId:903,date:"2026-10-08",lines:[[201,0.1,1230]]},requestSha256:"a".repeat(64)};
 const review=JSON.stringify({requestId:"schema-review",reason:"Synthetic explicit allocation review"}),source=JSON.stringify({retainedRefundVersion:parent.version}),requestJson=JSON.stringify(request);
 const row={id:"merch_credit_"+"c".repeat(64),organization_id:"org_tngo",company_id:1,website_id:1,mode:"test",refund_operation_id:op.operationId,order_id:parent.order_id,account_user_id:parent.account_user_id,source_refund_version:parent.version,
 request_review_json:review,request_review_sha256:hash(review),source_json:source,source_sha256:hash(source),request_json:requestJson,request_sha256:request.requestSha256,requested_by_email:"owner@fixture.test",requested_by_account_user_id:"clerk:user_owner",updated_by_email:"owner@fixture.test",updated_by_account_user_id:"clerk:user_owner",version:1,phase:"request_retained",native_credit_id:null,snapshot_json:null,snapshot_sha256:null,approval_json:null,approval_sha256:null,approved_by_email:null,approved_by_account_user_id:null,applied_result_json:null,applied_result_sha256:null,lease_token:null,lease_until:null,created_at:parent.updated_at,updated_at:parent.updated_at};
 const insert=(patch={})=>{const r={...row,...patch};return f.raw.prepare("INSERT INTO merchandise_refund_credit_operations("+Object.keys(r).join(",")+") VALUES("+Object.keys(r).map(()=>"?").join(",")+")").run(...Object.values(r));};
 const update=patch=>f.raw.prepare("UPDATE merchandise_refund_credit_operations SET version=version+1,"+Object.keys(patch).map(k=>k+"=?").join(",")+" WHERE id=?").run(...Object.values(patch),row.id);
 return {...f,op,parent,row,insert,update};
}
test("0068 preserves existing refund rows and exact paired receipts during upgrade",async t=>{
 const f=await fixture(t);f.raw.exec("DROP TABLE merchandise_refund_credit_operations");
 const before=f.durableRefund(),columns=f.raw.prepare("PRAGMA table_info(merchandise_refund_operations)").all();
 f.raw.exec(readFileSync(new URL("../drizzle/0068_merchandise_refund_credit_operations.sql",import.meta.url),"utf8"));
 assert.equal(f.durableRefund(),before);assert.deepEqual(f.raw.prepare("PRAGMA table_info(merchandise_refund_operations)").all(),columns);
 assert.equal(columns.length,35);assert.deepEqual(await f.getRefund(f.op.operationId),f.op);f.insert();
});
test("credit insertion binds the exact succeeded parent, account, version and native identity",async t=>{
 const f=await fixture(t);
 for(const patch of [{company_id:3},{website_id:2},{mode:"live"},{account_user_id:"clerk:user_other"},{refund_operation_id:"merch_refund_"+"b".repeat(64)},{source_refund_version:f.parent.version-1},{version:2},{lease_token:"1".repeat(36),lease_until:1}]){
  assert.throws(()=>f.insert(patch));
 }
 for(const edit of [r=>r.refund.requestSha256="b".repeat(64),r=>r.expected.refundTransactionId++,r=>r.expected.refundId="re_other"]){
  const r=JSON.parse(f.row.request_json);edit(r);assert.throws(()=>f.insert({request_json:JSON.stringify(r)}));
 }
 f.insert();assert.throws(()=>f.insert({id:"merch_credit_"+"d".repeat(64)}));
});
test("pending, uncertain or changed paid sources cannot start a credit",async t=>{
 for(const change of ["pending","lease","order"])await t.test(change,async t=>{
  const f=await fixture(t);
  if(change==="order")f.raw.prepare("UPDATE merchandise_orders SET version=version+1 WHERE id=?").run(f.parent.order_id);
  else f.raw.prepare("UPDATE merchandise_refund_operations SET version=version+1,"+(change==="pending"?"provider_status='pending'":"lease_token='11111111-1111-1111-1111-111111111111',lease_until=1")+" WHERE id=?").run(f.parent.id);
  assert.throws(()=>f.insert({source_refund_version:change==="order"?f.parent.version:f.parent.version+1}));
 });
});
test("credit journal retains immutable intent, bounded pairs, and adjacent review phases",async t=>{
 const f=await fixture(t);f.insert();
 for(const patch of [{request_review_json:"{}"},{request_sha256:"b".repeat(64)},{requested_by_email:"other@fixture.test"},{source_refund_version:99},{lease_until:1},{phase:"applied"},{phase:"review_approved"},{snapshot_sha256:"a".repeat(64)}])assert.throws(()=>f.update(patch));
 assert.throws(()=>f.raw.prepare("DELETE FROM merchandise_refund_credit_operations WHERE id=?").run(f.row.id));
 const snapshot=JSON.stringify(["explicit native draft",901]);f.update({phase:"draft_claimed",native_credit_id:901,snapshot_json:snapshot,snapshot_sha256:hash(snapshot)});
 for(const patch of [{native_credit_id:902},{snapshot_json:"[]"},{phase:"request_retained"},{phase:"applied"}])assert.throws(()=>f.update(patch));
 const approval=JSON.stringify({reviewed:true,snapshotSha256:hash(snapshot)});
 f.update({phase:"review_approved",approval_json:approval,approval_sha256:hash(approval),approved_by_email:"owner@fixture.test",approved_by_account_user_id:"clerk:user_owner"});
 assert.throws(()=>f.update({approved_by_email:"other@fixture.test"}));
 const applied=JSON.stringify({creditId:901,applied:true});f.update({phase:"applied",applied_result_json:applied,applied_result_sha256:hash(applied)});
 assert.throws(()=>f.update({applied_result_json:"{}"}));
 assert.equal(f.raw.prepare("SELECT phase FROM merchandise_refund_credit_operations WHERE id=?").get(f.row.id).phase,"applied");
 // A later provider failure remains recordable; the credit row is retained as evidence.
 f.raw.prepare("UPDATE merchandise_refund_operations SET version=version+1,provider_status='failed' WHERE id=?").run(f.parent.id);
 assert.equal(f.refundRow().provider_status,"failed");
});
test("credit JSON and hash boundaries reject oversized or malformed retained inputs",async t=>{
 const f=await fixture(t);
 for(const patch of [{request_review_json:"x"},{request_review_json:JSON.stringify("x".repeat(4096))},{source_json:JSON.stringify("x".repeat(262144))},{request_json:JSON.stringify({requestSha256:"a".repeat(64),large:"x".repeat(24000)})},{source_sha256:"g".repeat(64)},{request_review_sha256:"A".repeat(64)}])assert.throws(()=>f.insert(patch));
 f.insert();
});
