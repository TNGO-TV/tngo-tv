import {CommerceError} from "../domain/commerce-policy";
import {createMerchandiseRefundFinalizedSource} from "./merchandise-refund-finalized-source";
import {createMerchandiseRefundAccounting} from "./merchandise-refund-accounting";
import type {createMerchandiseRefundOperations} from "./merchandise-refund-operations";
import type {createMerchandiseRefundCredits} from "./merchandise-refund-credits";
import type {createMerchandiseCreditAccountingSource} from "./merchandise-credit-accounting-source";
type Database=D1Database|D1DatabaseSession;
/** Owner completion composition. A completed credit keeps its immutable credit
 * version; subsequent observations advance the separate refund journal. */
export function createMerchandiseRefundCompletion({db,refunds,credits,source}:{db:Database;refunds:ReturnType<typeof createMerchandiseRefundOperations>;credits:ReturnType<typeof createMerchandiseRefundCredits>;source:ReturnType<typeof createMerchandiseCreditAccountingSource>}){
 const history=createMerchandiseRefundFinalizedSource({db,refunds}),accounting=createMerchandiseRefundAccounting({db,credits,history,source});
 async function completedCredit(account:string,id:string,version?:number){
  const row=await db.prepare("SELECT r.phase FROM merchandise_refund_credit_operations c JOIN merchandise_refund_operations r ON r.id=c.refund_operation_id AND r.account_user_id=c.account_user_id WHERE c.id=? AND c.account_user_id=? AND c.organization_id='org_tngo' AND r.organization_id='org_tngo'").bind(id,account).first<{phase:string}>();
  if(row?.phase!=="accounting_verified")return null;
  const c=await history.capture(account,id,version===undefined?{}:{expectedCreditVersion:version}),record=c.completionReceipt.record;
  await c.assertCurrent();
  return {creditOperationId:id,refundOperationId:c.refundOperationId,orderId:String(c.order.id),version:c.creditVersion,phase:"accounting_verified" as const,pending:c.pending,retryAvailable:false,providerStatus:c.latestObservation.status,requiresDraftReview:false,mode:"test" as const,
   draftReview:{snapshotSha256:String(record.creditRow.snapshot_sha256),snapshot:c.bundle.review.snapshot},
   accounting:{accountingVerified:true,orderVersion:Number(record.orderAfter.version),status:String(record.orderAfter.status),refundedMinor:record.evidence.totalMinor,currency:"USD" as const,held:c.held,mode:"test" as const}};
 }
 async function completedRefund(account:string,id:string){
  const row=await db.prepare("SELECT c.id FROM merchandise_refund_credit_operations c JOIN merchandise_refund_operations r ON r.id=c.refund_operation_id AND r.account_user_id=c.account_user_id WHERE r.id=? AND r.account_user_id=? AND c.organization_id='org_tngo' AND r.organization_id='org_tngo' AND r.phase='accounting_verified'").bind(id,account).first<{id:string}>();
  if(!row)return null;
  const c=await history.capture(account,row.id);await c.assertCurrent();
  return {operationId:c.refundOperationId,orderId:String(c.order.id),version:c.refundVersion,phase:"accounting_verified" as const,providerStatus:c.latestObservation.status,pending:c.pending,retryAvailable:c.pending&&c.leaseUntil!==null&&c.leaseUntil<=Date.now(),mode:"test" as const};
 }
 async function finalize(account:string,id:string,version:number){
  await accounting.finalize(account,id,version);
  const result=await completedCredit(account,id,version);if(!result)throw new CommerceError("REFUND_ACCOUNTING_COMMIT_UNCONFIRMED",409);return result;
 }
 return {history,completedCredit,completedRefund,finalize};
}
