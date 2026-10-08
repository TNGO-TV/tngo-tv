import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import type {createMerchandiseCreditAccountingSource,RetainedAppliedCredit} from "./merchandise-credit-accounting-source";
type Database=D1Database|D1DatabaseSession;
type Row=Record<string,unknown>;
type Evidence=Awaited<ReturnType<ReturnType<typeof createMerchandiseCreditAccountingSource>["verify"]>>;
export type MerchandiseRefundAccountingRecord={
 schemaVersion:1;organizationId:"org_tngo";companyId:1;websiteId:1;mode:"test";accountUserId:string;
 creditOperationId:string;creditVersion:number;refundOperationId:string;bundle:RetainedAppliedCredit;
 refundBefore:Row;refundAfter:Row;creditRow:Row;orderBefore:Row;orderAfter:Row;
 orderReceipt:{id:string;version:number;action:string;sha256:string;payload:string;createdAt:string};
 evidence:Evidence;priorReceipts:{creditOperationId:string;payloadSha256:string}[];actor:{email:string;accountUserId:string};createdAt:string;
};
const stable=creatorPostingCanonical,TOPIC="tngo.odoo.merchandise.refund.accounting.inactive";
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string)=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const account=(v:unknown):v is string=>typeof v==="string"&&/^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
const positive=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>0;
function fail():never{throw new CommerceError("REFUND_ACCOUNTING_RECEIPT_INVALID",503);}
function validate(v:unknown):asserts v is MerchandiseRefundAccountingRecord{
 if(!exact(v,"schemaVersion organizationId companyId websiteId mode accountUserId creditOperationId creditVersion refundOperationId bundle refundBefore refundAfter creditRow orderBefore orderAfter orderReceipt evidence priorReceipts actor createdAt"))fail();
 const r=v as MerchandiseRefundAccountingRecord;
 if(r.schemaVersion!==1||r.organizationId!=="org_tngo"||r.companyId!==1||r.websiteId!==1||r.mode!=="test"||!account(r.accountUserId)||!/^merch_credit_[a-f0-9]{64}$/.test(r.creditOperationId)||!/^merch_refund_[a-f0-9]{64}$/.test(r.refundOperationId)||!positive(r.creditVersion)
  ||!exact(r.bundle,"request result review approvedRefund")||!exact(r.actor,"email accountUserId")||!account(r.actor.accountUserId)||typeof r.actor.email!=="string"||r.actor.email.length<3||r.actor.email.length>254||!Number.isFinite(Date.parse(r.createdAt))
  ||![r.refundBefore,r.refundAfter,r.creditRow,r.orderBefore,r.orderAfter,r.evidence].every(object)||!exact(r.orderReceipt,"id version action sha256 payload createdAt")||!positive(r.orderReceipt.version)||!hex(r.orderReceipt.sha256)||typeof r.orderReceipt.payload!=="string"
  ||!Array.isArray(r.priorReceipts)||r.priorReceipts.length>19||r.priorReceipts.some(p=>!exact(p,"creditOperationId payloadSha256")||!/^merch_credit_[a-f0-9]{64}$/.test(p.creditOperationId)||!hex(p.payloadSha256))||new Set(r.priorReceipts.map(p=>p.creditOperationId)).size!==r.priorReceipts.length)fail();
 if(r.creditRow.id!==r.creditOperationId||r.creditRow.version!==r.creditVersion||r.creditRow.phase!=="applied"||r.creditRow.lease_token!==null||r.refundBefore.id!==r.refundOperationId||r.refundAfter.id!==r.refundOperationId
  ||r.refundBefore.phase!=="provider_observed"||r.refundAfter.phase!=="accounting_verified"||r.refundBefore.provider_status!=="succeeded"||r.refundAfter.provider_status!=="succeeded"||r.refundBefore.lease_token!==null||r.refundAfter.lease_token!==null
  ||r.refundAfter.version!==Number(r.refundBefore.version)+1||r.orderAfter.version!==Number(r.orderBefore.version)+1||r.orderReceipt.version!==r.orderAfter.version||r.orderReceipt.action!==r.orderAfter.status
  ||r.orderBefore.id!==r.orderAfter.id||r.creditRow.order_id!==r.orderBefore.id||r.creditRow.refund_operation_id!==r.refundOperationId||r.refundBefore.order_id!==r.orderBefore.id||r.refundAfter.order_id!==r.orderBefore.id
  ||[r.creditRow,r.refundBefore,r.refundAfter,r.orderBefore,r.orderAfter].some(row=>row.organization_id!=="org_tngo"||row.company_id!==1||row.website_id!==1||row.mode!=="test"||row.account_user_id!==r.accountUserId))fail();
 if(stable(r).length>524288)fail();
}
/** Private paired evidence storage. Business capture additionally validates the
 * frozen rows against current journals and the original economic source. */
export function createMerchandiseRefundAccountingReceipts({db}:{db:Database}){
 if(typeof window!=="undefined")fail();
 const sql="SELECT a.payload_json AS payload,a.request_id AS hash,a.actor_email AS actor FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.organization_id=a.organization_id AND o.aggregate_type=a.entity_type AND o.aggregate_id=a.entity_id AND o.payload_json=a.payload_json AND o.topic=? WHERE a.id=? AND a.organization_id='org_tngo' AND a.entity_type='merchandise_refund_accounting' AND a.entity_id=? AND a.action='merchandise.refund.accounting'";
 const guard=(id:string,payload:string,hash:string,actor:string)=>db.prepare("SELECT CASE WHEN EXISTS("+sql+" AND a.payload_json=? AND a.request_id=? AND a.actor_email=?) THEN 1 ELSE json_extract('refund accounting receipt changed','$') END").bind(TOPIC,id+":accounting",id,payload,hash,actor);
 async function read(accountUserId:string,id:string){
  if(!account(accountUserId)||!/^merch_credit_[a-f0-9]{64}$/.test(id))fail();
  const row=await db.prepare(sql).bind(TOPIC,id+":accounting",id).first<{payload:string;hash:string;actor:string}>();
  if(!row){
   if(await db.prepare("SELECT 1 FROM audit_events WHERE id=? UNION ALL SELECT 1 FROM outbox_events WHERE id=? LIMIT 1").bind(id+":accounting",id+":accounting").first())fail();
   return null;
  }
  if(row.payload.length>524288||!hex(row.hash)||await sha256Hex(row.payload)!==row.hash)fail();
  let record:unknown;try{record=JSON.parse(row.payload);}catch{fail();}validate(record);
  if(record.accountUserId!==accountUserId||record.creditOperationId!==id||record.actor.email!==row.actor||stable(record)!==row.payload||await sha256Hex(record.orderReceipt.payload)!==record.orderReceipt.sha256)fail();
  return {record,payloadSha256:row.hash,guardStatements:[guard(id,row.payload,row.hash,row.actor)]};
 }
 async function statements(input:MerchandiseRefundAccountingRecord){
  const record=structuredClone(input);validate(record);const payload=stable(record),hash=await sha256Hex(payload),id=record.creditOperationId,event=id+":accounting";
  if(await sha256Hex(record.orderReceipt.payload)!==record.orderReceipt.sha256)fail();
  return [
   db.prepare("INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'merchandise.refund.accounting','merchandise_refund_accounting',?,?,?)").bind(event,record.actor.email,id,hash,payload),
   db.prepare("INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at) VALUES(?,'org_tngo',?,'merchandise_refund_accounting',?,?,?)").bind(event,TOPIC,id,payload,record.createdAt),
   guard(id,payload,hash,record.actor.email)
  ];
 }
 return {read,statements};
}
