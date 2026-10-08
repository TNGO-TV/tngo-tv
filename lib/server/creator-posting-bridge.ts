import {CommerceError} from "../domain/commerce-policy";
import {parseCreatorPostingBridgeInput,parseCreatorPostingDescriptor,parseCreatorPostingSnapshot,creatorPostingDescriptorHash,exactCreatorObject,type CreatorPostingDescriptor} from "../domain/creator-posting-bridge";
import {createCommittedCreatorInvoiceSource} from "./odoo-creator-invoice-source";
import {createCreatorNativePostingRequest,validateCreatorNativePostingRequest,validateCreatorNativePostingResult,creatorPostingCanonical,readCreatorPostingReceipt,saveCreatorPostingReceipt} from "./creator-native-posting";
type Database=D1Database|D1DatabaseSession;
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
/** Internal dedicated-capability route only. Customer identity is read from committed subscription storage.
 * Native credential/action execution remain on the VPS, never in Worker bindings or browser input. */
export function createCreatorPostingBridgeService({db}:{db:Database}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 const sources=createCommittedCreatorInvoiceSource({db});
 async function source(invoiceId:string){const s=await sources.get(invoiceId);if(!s)fail("CREATOR_INVOICE_NOT_FOUND",404);return s;}
 async function customer(invoiceId:string,accountUserId:string){
  const row=await db.prepare("SELECT s.user_email FROM creator_subscriptions s JOIN creator_subscription_invoices i ON i.subscription_id=s.id WHERE i.id=? AND s.account_user_id=? AND s.organization_id='org_tngo' AND s.company_id=1 AND s.website_id=1 AND s.mode='test'")
   .bind(invoiceId,accountUserId).first<{user_email:string}>();
  if(!row)fail("CREATOR_POSTING_SCOPE_CHANGED");
  return {name:row.user_email,email:row.user_email,expectedPartnerId:null};
 }
 async function snapshot(invoiceId:string){
  const current=await source(invoiceId),raw=await readCreatorPostingReceipt(db,invoiceId,"requested"),rawDescriptor=await readCreatorPostingReceipt(db,invoiceId,"descriptor");
  if(!raw||!rawDescriptor)fail("CREATOR_POSTING_NOT_PREPARED",404);
  const request=await validateCreatorNativePostingRequest(raw),descriptor=parseCreatorPostingDescriptor(rawDescriptor);
  if(request.source.accountUserId!==current.accountUserId||request.source.subscriptionId!==current.subscriptionId||!same(request.config,descriptor.config))fail("CREATOR_POSTING_SCOPE_CHANGED");
  const confirmation=await readCreatorPostingReceipt(db,invoiceId,"confirmed");
  let result=null;
  if(confirmation){
   if(!exactCreatorObject(confirmation,"request result")&&!exactCreatorObject(confirmation,"native request result"))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
   if(!same(confirmation.request,request))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
   result=validateCreatorNativePostingResult(confirmation.result,request);
  }
  const now=await source(invoiceId);
  if(!same(now,current))fail("CREATOR_POSTING_SOURCE_CHANGED");
  return parseCreatorPostingSnapshot({schemaVersion:1,invoiceId,descriptor,request,currentSourceSha256:current.sourceSha256,
   disposition:same(current,request.source)&&same(await customer(invoiceId,current.accountUserId),request.customer)?"create_or_recover":"lookup_only",confirmation:result});
 }
 async function prepare(invoiceId:string,descriptor:CreatorPostingDescriptor){
  const current=await source(invoiceId),existing=await readCreatorPostingReceipt(db,invoiceId,"descriptor");
  if(existing&&!same(parseCreatorPostingDescriptor(existing),descriptor))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
  const prior=await readCreatorPostingReceipt(db,invoiceId,"requested");
  if(prior&&!same((await validateCreatorNativePostingRequest(prior)).config,descriptor.config))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
  if(!existing)await saveCreatorPostingReceipt(db,invoiceId,"descriptor",descriptor,current);
  if(!prior){
   const request=await createCreatorNativePostingRequest(current,await customer(invoiceId,current.accountUserId),descriptor.config);
   await saveCreatorPostingReceipt(db,invoiceId,"requested",request,current);
  }
  return snapshot(invoiceId);
 }
 return {async handle(body:unknown):Promise<object>{
  const input=parseCreatorPostingBridgeInput(body);
  if(input.operation==="prepare")return prepare(input.invoiceId,input.descriptor);
  const state=await snapshot(input.invoiceId);
  if(input.operation==="read")return state;
  if(input.requestSha256!==state.request.requestSha256||input.descriptorSha256!==await creatorPostingDescriptorHash(state.descriptor))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED");
  const result=validateCreatorNativePostingResult(input.result,state.request);
  const native={descriptorSha256:input.descriptorSha256,evidenceSha256:input.nativeEvidenceSha256,observedAt:input.observedAt};
  const prior=await readCreatorPostingReceipt(db,input.invoiceId,"confirmed");
  if(prior){
   if((!exactCreatorObject(prior,"native request result")&&!exactCreatorObject(prior,"request result"))||!same(prior.request,state.request)||!same(prior.result,result))fail("CREATOR_POSTING_RECEIPT_UNAVAILABLE",503);
   if(!same(prior.native,native)&&Math.abs(Date.now()-Date.parse(input.observedAt))>900000)fail("CREATOR_POSTING_OBSERVATION_EXPIRED");
  }else{
   if(Math.abs(Date.now()-Date.parse(input.observedAt))>900000)fail("CREATOR_POSTING_OBSERVATION_EXPIRED");
   const current=await source(input.invoiceId);
   if(current.sourceSha256!==state.currentSourceSha256)fail("CREATOR_POSTING_SOURCE_CHANGED");
   await saveCreatorPostingReceipt(db,input.invoiceId,"confirmed",{request:state.request,result,native},current);
  }
  const current=await snapshot(input.invoiceId);
  return {accepted:true,invoiceId:input.invoiceId,requestSha256:input.requestSha256,replayed:!!prior,
   status:current.disposition==="create_or_recover"?"posted":"source_changed",result};
 }};
}
