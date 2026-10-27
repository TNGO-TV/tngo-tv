import {requireOdooEnabled} from './odoo-enabled';
import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import {creatorPostingCanonical} from "./creator-native-posting";
import {createCreatorNativePostingTransport} from "./creator-native-posting-transport";
import {parseCreatorSettlementDescriptor,validateCreatorSettlementRequest,validateCreatorSettlementResult,CREATOR_SETTLEMENT_MAX_CREDITS,type CreatorSettlementDescriptor,type CreatorSettlementRequest,type CreatorSettlementResult,type CreatorSettlementPosting} from "../domain/creator-settlement-bridge";
import {exactCreatorObject,type CreatorPostingDescriptor} from "../domain/creator-posting-bridge";
import {nativeUsdMinor} from "./odoo-native-invoice-reader";
const ORIGIN="https://tngo-tv.odoo.com";
const CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
const exact=exactCreatorObject;
function fail(code="CREATOR_SETTLEMENT_NATIVE_CHANGED",status=409):never{throw new CommerceError(code,status);}
const ids=(v:unknown):v is number[]=>Array.isArray(v)&&v.length<=CREATOR_SETTLEMENT_MAX_CREDITS&&v.every(positive)&&new Set(v).size===v.length;
const setSame=(a:unknown,b:number[])=>ids(a)&&same([...a].sort((x,y)=>x-y),[...b].sort((x,y)=>x-y));
const MOVE=["id","company_id","website_id","partner_id","currency_id","move_type","state","payment_state","ref","journal_id","reversed_entry_id","amount_total","amount_residual","amount_tax","invoice_line_ids","line_ids","reversal_move_ids","reconciled_payment_ids","matched_payment_ids","x_tngo_creator_invoice_id","x_tngo_creator_posting_receipt","x_tngo_creator_settlement_receipt"];
const PAYMENT=["id","company_id","partner_id","currency_id","journal_id","payment_method_line_id","payment_method_id","outstanding_account_id","destination_account_id","payment_type","partner_type","memo","amount","state","move_id","is_reconciled","is_matched","reconciled_invoice_ids","reconciled_bill_ids"];
const LINE=["id","company_id","move_id","partner_id","currency_id","account_id","display_type","balance","amount_currency","reconciled","product_id","quantity","price_unit","price_subtotal","price_total","tax_ids"];
/** Fixed VPS JSON2 calls only. No caller-selected RPC, payment dispatch or Worker native credential. */
export function createCreatorNativeSettlementTransport(options:{getApiKey:()=>Promise<string>;actionId:number;postingActionId:number;fetch?:typeof fetch;timeoutMs?:number}){
 requireOdooEnabled();
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||Object.keys(options).some(k=>!["getApiKey","actionId","postingActionId","fetch","timeoutMs"].includes(k))
  ||typeof options.getApiKey!=="function"||!positive(options.actionId)||!positive(options.postingActionId)||options.actionId===options.postingActionId
  ||options.timeoutMs!==undefined&&(!positive(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_SETTLEMENT_TRANSPORT_INVALID",500);
 const original=createCreatorNativePostingTransport({getApiKey:options.getApiKey,actionId:options.postingActionId,fetch:options.fetch,timeoutMs:options.timeoutMs});
 const send=options.fetch??fetch;
 async function call(model:string,method:string,args:Record<string,unknown>){
  let key:string;try{key=await options.getApiKey();}catch{fail("CREATOR_SETTLEMENT_CREDENTIAL_UNAVAILABLE");}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))fail("CREATOR_SETTLEMENT_CREDENTIAL_UNAVAILABLE");
  const endpoint=ORIGIN+"/json/2/"+model+"/"+method,body=JSON.stringify(args);
  if(body.length>24000)fail("CREATOR_SETTLEMENT_REQUEST_TOO_LARGE",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
  try{
   requireOdooEnabled();
   const response=await send(endpoint,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},
    body,redirect:"error",cache:"no-store",credentials:"omit",signal:controller.signal});
   if(response.redirected||response.url&&response.url!==endpoint)fail("CREATOR_SETTLEMENT_REDIRECT_REJECTED");
   if(response.status!==200){await response.body?.cancel().catch(()=>{});fail(response.status===401||response.status===403?"CREATOR_SETTLEMENT_AUTH_UNAVAILABLE":"CREATOR_SETTLEMENT_NATIVE_UNAVAILABLE");}
   if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)fail("CREATOR_SETTLEMENT_RESPONSE_INVALID");
   const length=response.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>32768))fail("CREATOR_SETTLEMENT_RESPONSE_TOO_LARGE");
   const stream=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   const cancel=()=>{void stream.cancel().catch(()=>{});};controller.signal.addEventListener("abort",cancel,{once:true});
   try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.length;
    if(size>32768)fail("CREATOR_SETTLEMENT_RESPONSE_TOO_LARGE");chunks.push(value);}}
   finally{controller.signal.removeEventListener("abort",cancel);await stream.cancel().catch(()=>{});stream.releaseLock();}
   if(controller.signal.aborted)fail("CREATOR_SETTLEMENT_TIMEOUT");
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{fail("CREATOR_SETTLEMENT_RESPONSE_INVALID");}
  }catch(error){if(error instanceof CommerceError)throw error;fail(controller.signal.aborted?"CREATOR_SETTLEMENT_TIMEOUT":"CREATOR_SETTLEMENT_OUTCOME_UNKNOWN");}
  finally{clearTimeout(timer);controller.abort();}
 }

 function collect(){
  const reads:{model:string;method:string;args:Record<string,unknown>;result:unknown}[]=[];
  async function read(model:string,method:string,args:Record<string,unknown>){
   const result=await call(model,method,args);reads.push({model,method,args,result:structuredClone(result)});return result;
  }
  function one(v:unknown,id:number,fields:string[]){
   if(!Array.isArray(v)||v.length!==1||!exact(v[0],[...fields].sort().join(" "))||v[0].id!==id)fail();
   return v[0];
  }
  async function row(model:string,id:number,fields:string[]){return one(await read(model,"read",{ids:[id],fields,context:CONTEXT}),id,fields);}
  async function finish(){
   for(const r of reads)if(!same(await call(r.model,r.method,r.args),r.result))fail();
   return sha256Hex(creatorPostingCanonical(reads));
  }
  return {read,row,one,finish};
 }
 async function verifyDescriptor(value:CreatorSettlementDescriptor,posting:CreatorPostingDescriptor){
  const d=parseCreatorSettlementDescriptor(value);
  if(d.actionId!==options.actionId||posting.actionId!==options.postingActionId)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  const originalProof=await original.verifyDescriptor(posting),c=collect();
  async function xmlid(module:string,name:string,model:string){
   const fields=["id","model","res_id"],v=await c.read("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name]],fields,limit:2,order:"id asc",context:CONTEXT});
   if(!Array.isArray(v)||v.length!==1||!positive(v[0]?.id))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
   const row=c.one(v,v[0].id,fields);if(row.model!==model||!positive(row.res_id))fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");return row.res_id;
  }
  const aid=await xmlid("tngo_creator_settlement_online","settle_test_creator_invoice","ir.actions.server");
  const model=await xmlid("base","model_res_company","ir.model"),group=await xmlid("base","group_system","res.groups");
  const a=await c.row("ir.actions.server",aid,["id","model_id","group_ids","state","code"]);
  if(aid!==d.actionId||ref(a.model_id)!==model||!same(a.group_ids,[group])||a.state!=="code"||typeof a.code!=="string"||await sha256Hex(a.code.trim())!==d.actionCodeSha256)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  const company=await c.row("res.company",1,["id","x_tngo_creator_settlement_config"]),website=await c.row("website",1,["id","company_id"]);
  if(!same(company.x_tngo_creator_settlement_config,d.config)||ref(website.company_id)!==1)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  await bankScope(c,d.config,posting.config.currencyId);
  const evidence=await c.finish();
  if((await original.verifyDescriptor(posting)).evidenceSha256!==originalProof.evidenceSha256)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  return {descriptor:d,evidenceSha256:await sha256Hex(creatorPostingCanonical({posting:originalProof.evidenceSha256,settlement:evidence}))};
 }
 async function bankScope(c:ReturnType<typeof collect>,config:CreatorSettlementDescriptor["config"],currencyId:number){
  const bank=await c.row("account.journal",config.journalId,["id","active","company_id","type","currency_id","default_account_id"]);
  const cash=await c.row("account.account",config.bankAccountId,["id","active","company_ids","currency_id","account_type"]);
  if(bank.active!==true||ref(bank.company_id)!==1||bank.type!=="bank"||ref(bank.currency_id)!==currencyId||ref(bank.default_account_id)!==config.bankAccountId
   ||cash.active!==true||!ids(cash.company_ids)||!cash.company_ids.includes(1)||cash.account_type!=="asset_cash"||cash.currency_id!==false&&ref(cash.currency_id)!==currencyId)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  for(const [id,direction] of [[config.inboundMethodId,"inbound"],[config.outboundMethodId,"outbound"]] as const){
   const method=await c.row("account.payment.method.line",id,["id","journal_id","code","payment_type","payment_account_id"]);
   if(ref(method.journal_id)!==bank.id||method.code!=="manual"||method.payment_type!==direction||ref(method.payment_account_id)!==cash.id)fail("CREATOR_SETTLEMENT_DESCRIPTOR_CHANGED");
  }
 }
 async function post(value:CreatorSettlementRequest){
  const request=await validateCreatorSettlementRequest(value);
  return validateCreatorSettlementResult(await call("ir.actions.server","run",{ids:[options.actionId],context:{...CONTEXT,active_model:"res.company",active_id:1,active_ids:[1],tngo_creator_settlement:request}}),request);
 }
 async function observe(value:CreatorSettlementRequest,posting:CreatorSettlementPosting):Promise<{result:CreatorSettlementResult|null;evidenceSha256:string}>{
  const r=await validateCreatorSettlementRequest(value),p=posting.request,expected=posting.result;
  if(r.postingRequestSha256!==p.requestSha256||r.nativeInvoiceId!==expected.nativeInvoiceId)fail();
  const originalBefore=await original.observe(p);
  if(!originalBefore.result||!same(originalBefore.result,expected))fail();
  const c=collect(),invoice=await c.row("account.move",r.nativeInvoiceId,MOVE);
  if(!same(invoice.x_tngo_creator_posting_receipt,{request:p,result:expected}))fail();
  const raw=invoice.x_tngo_creator_settlement_receipt;
  if(!raw){
   if(raw!==false||!setSame(invoice.reversal_move_ids,[])||!setSame(invoice.reconciled_payment_ids,[])||!setSame(invoice.matched_payment_ids,[])
    ||nativeUsdMinor(invoice.amount_residual)!==10000||invoice.payment_state!=="not_paid")fail();
   const evidence=await c.finish(),after=await original.observe(p);
   if(after.evidenceSha256!==originalBefore.evidenceSha256)fail();
   return {result:null,evidenceSha256:await sha256Hex(creatorPostingCanonical({posting:after.evidenceSha256,settlement:evidence}))};
  }
  if(!exact(raw,"config credits paidMinor paymentId postingRequestSha256 refundedMinor requestSha256 result schemaVersion sourceSha256 sourceVersion")
   &&!exact(raw,"config credits paymentId postingRequestSha256 refundedMinor requestSha256 result schemaVersion sourceSha256 sourceVersion"))fail();
  if(raw.schemaVersion!==1||raw.postingRequestSha256!==r.postingRequestSha256||!same(raw.config,r.config)||!positive(raw.paymentId)
   ||!positive(raw.sourceVersion)||raw.sourceVersion>r.source.sourceVersion||!Number.isSafeInteger(raw.refundedMinor)||Number(raw.refundedMinor)<0
   ||Number(raw.refundedMinor)>r.source.refundedMinor||!Array.isArray(raw.credits)||raw.credits.length>CREATOR_SETTLEMENT_MAX_CREDITS
   ||typeof raw.sourceSha256!=="string"||!/^[a-f0-9]{64}$/.test(raw.sourceSha256)||typeof raw.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(raw.requestSha256))fail();
  const receiptRequest={...r,requestSha256:raw.requestSha256,source:{...r.source,sourceSha256:raw.sourceSha256,refundedMinor:Number(raw.refundedMinor)}};
  const result=validateCreatorSettlementResult(raw.result,receiptRequest);
  if(result.paymentId!==raw.paymentId||raw.sourceVersion===r.source.sourceVersion&&raw.sourceSha256!==r.source.sourceSha256)fail();
  await bankScope(c,r.config,expected.currencyId);
  async function scopeMove(v:Record<string,unknown>,id:number,amount:number,credit:boolean,paymentId:number){
   if(v.id!==id||ref(v.company_id)!==1||ref(v.website_id)!==1||ref(v.partner_id)!==expected.partnerId||ref(v.currency_id)!==expected.currencyId
    ||v.move_type!==(credit?"out_refund":"out_invoice")||v.state!=="posted"||v.payment_state!=="paid"||v.ref!==p.reference
    ||ref(v.journal_id)!==p.config.journalId||(credit?ref(v.reversed_entry_id)!==r.nativeInvoiceId:v.reversed_entry_id!==false)
    ||nativeUsdMinor(v.amount_total)!==amount||nativeUsdMinor(v.amount_residual)!==0||nativeUsdMinor(v.amount_tax)!==0
    ||!ids(v.invoice_line_ids)||v.invoice_line_ids.length!==1||!ids(v.line_ids)||v.line_ids.length!==2||!v.line_ids.includes(v.invoice_line_ids[0])
    ||!setSame(v.reconciled_payment_ids,[paymentId])||!setSame(v.matched_payment_ids,[paymentId]))fail();
   if(credit&&(v.x_tngo_creator_invoice_id!==false||v.x_tngo_creator_posting_receipt!==false||v.x_tngo_creator_settlement_receipt!==false||!setSame(v.reversal_move_ids,[])))fail();
   const productId=v.invoice_line_ids[0];
   const product=await c.row("account.move.line",productId,LINE),term=await c.row("account.move.line",v.line_ids.find(n=>n!==productId)!,LINE);
   const sign=credit?1:-1;
   if([product,term].some(l=>ref(l.company_id)!==1||ref(l.move_id)!==id||ref(l.partner_id)!==expected.partnerId||ref(l.currency_id)!==expected.currencyId)
    ||product.display_type!=="product"||ref(product.product_id)!==expected.productId||ref(product.account_id)!==p.config.incomeAccountId||product.quantity!==1
    ||nativeUsdMinor(product.price_unit)!==amount||nativeUsdMinor(product.price_subtotal)!==amount||nativeUsdMinor(product.price_total)!==amount||!setSame(product.tax_ids,[])
    ||product.amount_currency!==sign*amount/100||typeof product.balance!=="number"||!Number.isFinite(product.balance)||sign*product.balance<=0
    ||term.display_type!=="payment_term"||ref(term.account_id)!==p.config.receivableAccountId||term.amount_currency!==-sign*amount/100
    ||term.balance!==-product.balance||term.reconciled!==true)fail();
  }
  async function payment(id:number,target:number,amount:number,refund:boolean,memo:string){
   const v=await c.row("account.payment",id,PAYMENT),method=await c.row("account.payment.method",ref(v.payment_method_id)??0,["id","code"]);
   if(ref(v.company_id)!==1||ref(v.partner_id)!==expected.partnerId||ref(v.currency_id)!==expected.currencyId||ref(v.journal_id)!==r.config.journalId
    ||ref(v.payment_method_line_id)!==(refund?r.config.outboundMethodId:r.config.inboundMethodId)||method.code!=="manual"
    ||ref(v.outstanding_account_id)!==r.config.bankAccountId||ref(v.destination_account_id)!==p.config.receivableAccountId
    ||v.payment_type!==(refund?"outbound":"inbound")||v.partner_type!=="customer"||v.memo!==memo||nativeUsdMinor(v.amount)!==amount
    ||!["paid","reconciled"].includes(String(v.state))||v.is_reconciled!==true||v.is_matched!==true
    ||!setSame(v.reconciled_invoice_ids,[target])||!setSame(v.reconciled_bill_ids,[])||!positive(ref(v.move_id)))fail();
   const move=await c.row("account.move",ref(v.move_id)!,["id","state","company_id","line_ids"]);
   if(move.state!=="posted"||ref(move.company_id)!==1||!ids(move.line_ids)||move.line_ids.length!==2)fail();
   const lines:Record<string,unknown>[]=[];
   for(const id of move.line_ids)lines.push(await c.row("account.move.line",id,LINE));
   const liquid=lines.find(l=>ref(l.account_id)===r.config.bankAccountId),term=lines.find(l=>ref(l.account_id)===p.config.receivableAccountId),sign=refund?-1:1;
   if(!liquid||!term||lines.some(l=>ref(l.move_id)!==move.id||ref(l.company_id)!==1||ref(l.partner_id)!==expected.partnerId||ref(l.currency_id)!==expected.currencyId)
    ||liquid.amount_currency!==sign*amount/100||term.amount_currency!==-sign*amount/100||typeof liquid.balance!=="number"||!Number.isFinite(liquid.balance)
    ||sign*liquid.balance<=0||term.balance!==-liquid.balance||term.reconciled!==true)fail();
  }
  await scopeMove(invoice,r.nativeInvoiceId,10000,false,result.paymentId);
  await payment(result.paymentId,r.nativeInvoiceId,10000,false,p.reference+":payment");
  let total=0;const creditIds:number[]=[],paymentIds:number[]=[];
  for(const entry of raw.credits){
   if(!exact(entry,"amountMinor invoiceId paymentId requestSha256 sourceSha256")||![entry.amountMinor,entry.invoiceId,entry.paymentId].every(positive)
    ||typeof entry.sourceSha256!=="string"||!/^[a-f0-9]{64}$/.test(entry.sourceSha256)||typeof entry.requestSha256!=="string"||!/^[a-f0-9]{64}$/.test(entry.requestSha256))fail();
   total+=Number(entry.amountMinor);if(total>10000)fail();const cid=Number(entry.invoiceId),pid=Number(entry.paymentId);
   await scopeMove(await c.row("account.move",cid,MOVE),cid,Number(entry.amountMinor),true,pid);
   await payment(pid,cid,Number(entry.amountMinor),true,p.reference+":refund:"+total);
   creditIds.push(cid);paymentIds.push(pid);
  }
  if(total!==raw.refundedMinor||!same(result.creditNoteIds,creditIds)||!same(result.refundPaymentIds,paymentIds)||!setSame(invoice.reversal_move_ids,creditIds))fail();
  const evidence=await c.finish(),after=await original.observe(p);
  if(after.evidenceSha256!==originalBefore.evidenceSha256)fail();
  const exactRequest=raw.requestSha256===r.requestSha256&&raw.sourceSha256===r.source.sourceSha256&&raw.sourceVersion===r.source.sourceVersion&&raw.refundedMinor===r.source.refundedMinor;
  return {result:exactRequest?validateCreatorSettlementResult(result,r):null,evidenceSha256:await sha256Hex(creatorPostingCanonical({posting:after.evidenceSha256,settlement:evidence}))};
 }
 return {post,observe,verifyDescriptor};
}
