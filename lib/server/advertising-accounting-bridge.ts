import {CommerceError} from "../domain/commerce-policy";
import {parseAdvertisingBridgeRequest,type AdvertisingBridgeObservation,type AdvertisingBridgeReceipt} from "../domain/advertising-accounting-bridge";
import type {AdvertisingSponsorMapping} from "../domain/advertising-accounting";
import {createAdvertisingAccountingService} from "./advertising-accounting";
import {advertisingRequestAuthority,loadAdvertisingRequest,loadAdvertisingRequestReceipt,completeAdvertisingRequest,ADVERTISING_OWNER_SQL} from "./advertising-accounting-requests";
import {readBookingPaymentProof} from "./booking-payment-proof";
import {retrieveStripeTestObject} from "./stripe-academy";
import {sha256Hex} from "./crypto";
type Database=D1Database|D1DatabaseSession;
const stable=(v:unknown)=>JSON.stringify(v);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const MAP_TOPIC="tngo.odoo.advertising.mapping.inactive";
async function bindMapping(db:Database,requestId:string,mapping:AdvertisingSponsorMapping){
 const {request}=await advertisingRequestAuthority(db,requestId);
 if(mapping.accountUserId!==request.source.sponsorAccountUserId||mapping.channelId!==request.source.sponsorChannelId)fail("ADVERTISING_SPONSOR_MAPPING_INVALID");
 const id="ad_mapping_"+await sha256Hex(request.contractId),payload=stable({schemaVersion:1,contractId:request.contractId,mapping,mappingSha256:await sha256Hex(stable(mapping))});
 const recover=async()=>{
  const pair=await db.prepare(`SELECT a.payload_json AS payload FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
   AND o.organization_id=a.organization_id AND o.aggregate_id=a.entity_id WHERE a.id=? AND a.organization_id='org_tngo' AND a.action='advertising.mapping.bound'
   AND a.entity_type='advertising_contract' AND o.topic=? AND o.aggregate_type='advertising_contract'`).bind(id,MAP_TOPIC).first<{payload:string}>();
  if(!pair)return false;if(pair.payload!==payload)fail("ADVERTISING_MAPPING_ALREADY_BOUND");return true;
 };
 const contract=await db.prepare("SELECT mapping_json FROM advertising_accounting_contracts WHERE id=?").bind(request.contractId).first<{mapping_json:string}>();
 if(contract&&contract.mapping_json!==stable(mapping))fail("ADVERTISING_MAPPING_ALREADY_BOUND");
 if(await recover())return;
 try{await db.batch([
  db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
   SELECT ?,'org_tngo','protected-commerce-bridge','advertising.mapping.bound','advertising_contract',?,?,? WHERE `+ADVERTISING_OWNER_SQL)
   .bind(id,request.contractId,requestId,payload,request.requestedByEmail),
  db.prepare(`INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
   SELECT ?,'org_tngo',?,'advertising_contract',?,?,? WHERE changes()=1`).bind(id,MAP_TOPIC,request.contractId,payload,new Date().toISOString()),
  db.prepare(`SELECT CASE WHEN EXISTS(SELECT 1 FROM audit_events a JOIN outbox_events o ON o.id=a.id AND o.payload_json=a.payload_json
   WHERE a.id=? AND a.payload_json=? AND o.topic=?) THEN 1 ELSE json_extract('incomplete advertising mapping receipt','$') END`).bind(id,payload,MAP_TOPIC),
 ]);}catch{if(await recover())return;await advertisingRequestAuthority(db,requestId);fail("ADVERTISING_MAPPING_UNAVAILABLE",503);}
}
export function createAdvertisingBridgeService({db,stripeRead=retrieveStripeTestObject}:{db:Database;stripeRead?:(path:string)=>Promise<unknown>}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const accounting=createAdvertisingAccountingService({db});
 async function recover(input:AdvertisingBridgeObservation):Promise<AdvertisingBridgeReceipt|null>{
  const {request,sha256}=await loadAdvertisingRequest(db,input.requestId);
  if(sha256!==input.requestSha256)fail("ADVERTISING_REQUEST_CHANGED");
  const completed=await loadAdvertisingRequestReceipt(db,input.requestId);
  const rows=await db.prepare(`SELECT n.id,n.observation_json,c.mapping_json FROM advertising_accounting_observations n JOIN advertising_accounting_contracts c ON c.id=n.contract_id
   WHERE n.contract_id=? AND (n.id=? OR n.sequence=?) ORDER BY n.sequence DESC`)
   .bind(request.contractId,completed?.observationId??"",request.expectedFinancialSequence+1).all<{id:string;observation_json:string;mapping_json:string}>();
  for(const row of rows.results??[]){
   const previous=JSON.parse(row.observation_json);
   if(previous.sourceSha256!==input.observation.sourceSha256)continue;
   if(row.mapping_json!==stable(input.mapping)||stable(previous)!==stable(input.observation))fail("ADVERTISING_REQUEST_RECEIPT_CONFLICT");
   const receipt=await loadAdvertisingRequestReceipt(db,input.requestId);
   if(receipt){if(receipt.observationId!==row.id)fail("ADVERTISING_REQUEST_RECEIPT_CONFLICT");return receipt;}
   // A committed result can be acknowledged after source changes. Never reapply it to the ledger.
   return completeAdvertisingRequest(db,input.requestId,row.id);
  }
  if(await loadAdvertisingRequestReceipt(db,input.requestId))fail("ADVERTISING_REQUEST_RECEIPT_CONFLICT");
  return null;
 }
 return {async handle(body:unknown):Promise<object>{
  const input=parseAdvertisingBridgeRequest(body);
  if(input.operation==="observe"){
   if(await sha256Hex(stable(input.mapping))!==input.observation.mappingSha256)fail("ADVERTISING_BRIDGE_INVALID_REQUEST",400);
   const replay=await recover(input);if(replay)return {...replay,replayed:true};
  }
  const snapshot=await accounting.requestSource(input.requestId);
  if(input.operation==="read")return snapshot;
  if(input.requestSha256!==snapshot.requestSha256)fail("ADVERTISING_REQUEST_CHANGED");
  await bindMapping(db,input.requestId,input.mapping);
  if(input.operation==="payment-proof"||input.providerProofRefs){
   let proof;try{proof=await readBookingPaymentProof(stripeRead,input.mapping,input.providerProofRefs!);}catch{fail("ADVERTISING_PROVIDER_PROOF_UNAVAILABLE",503);}
   const current=await accounting.requestSource(input.requestId);
   if(stable(current)!==stable(snapshot))fail("ADVERTISING_REQUEST_CHANGED");
   await bindMapping(db,input.requestId,input.mapping);
   if(input.operation==="payment-proof")return proof;
   if(input.observation.grossMinor!==proof.intent.amount||input.observation.paidMinor!==proof.intent.amount_received
    ||input.observation.refundedMinor!==proof.charge.amount_refunded||proof.refunds.reduce((sum,v)=>sum+Number(v.amount),0)!==proof.charge.amount_refunded
    ||input.observation.disputed!==proof.charge.disputed)fail("ADVERTISING_PROVIDER_PROOF_MISMATCH");
  }
  if(input.observation.nativeOrderId!==snapshot.nativeOrderId)fail("ADVERTISING_NATIVE_ORDER_SCOPE_CHANGED");
  if(Date.parse(input.observation.observedAt)<Date.now()-900000)fail("ADVERTISING_OBSERVATION_EXPIRED");
  const reader={get:async(source:unknown,order:number)=>{
   if(stable(source)!==stable(snapshot.source)||order!==snapshot.nativeOrderId)fail("ADVERTISING_REQUEST_CHANGED");
   return {mapping:input.mapping,observation:input.observation};
  }};
  const executor=createAdvertisingAccountingService({db,nativeReader:reader});
  const result=await executor.executeRequest(input.requestId);
  if(!("observationId" in result))fail("ADVERTISING_REQUEST_UNAVAILABLE",503);
  return completeAdvertisingRequest(db,input.requestId,result.observationId);
 }};
}
