import {reviewedPaymentFixture} from "./merchandise-reviewed-payment-fixture.mjs";
export async function refundSchemaFixture(t){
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
