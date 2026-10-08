import {parseCreatorPostingDescriptor,type CreatorPostingDescriptor} from "../domain/creator-posting-bridge";
import {sha256Hex} from "./crypto";
import {CommerceError} from "../domain/commerce-policy";
import {creatorPostingCanonical,validateCreatorNativePostingRequest,validateCreatorNativePostingResult,type CreatorNativePostingRequest,type CreatorNativePostingResult} from "./creator-native-posting";
const ORIGIN="https://tngo-tv.odoo.com";
const CONTEXT={allowed_company_ids:[1],website_id:1,active_test:false,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown)=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const same=(a:unknown,b:unknown)=>creatorPostingCanonical(a)===creatorPostingCanonical(b);
function fail(code:string,status=503):never{throw new CommerceError(code,status);}
const MOVE_FIELDS=["id","company_id","website_id","partner_id","currency_id","move_type","state","ref","journal_id","reversed_entry_id","amount_total","amount_tax","invoice_line_ids","line_ids","x_tngo_creator_invoice_id","x_tngo_creator_posting_receipt"];
const LINE_FIELDS=["id","company_id","move_id","partner_id","currency_id","product_id","account_id","quantity","price_unit","price_subtotal","price_total","tax_ids","display_type","balance","amount_currency"];
/** VPS-only credential callback. Exactly one configured native action and bounded
 * scoped reads; no caller-selected model, method, URL, credential or context. */
export function createCreatorNativePostingTransport(options:{getApiKey:()=>Promise<string>;actionId:number;fetch?:typeof fetch;timeoutMs?:number}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 if(!options||Object.keys(options).some(k=>!["getApiKey","actionId","fetch","timeoutMs"].includes(k))
  ||typeof options.getApiKey!=="function"||!positive(options.actionId)
  ||options.fetch!==undefined&&typeof options.fetch!=="function"
  ||options.timeoutMs!==undefined&&(!positive(options.timeoutMs)||options.timeoutMs<100||options.timeoutMs>15000))fail("CREATOR_POSTING_TRANSPORT_INVALID",500);
 const send=options.fetch??fetch;
 async function call(model:string,method:string,args:Record<string,unknown>){
  let key:string;try{key=await options.getApiKey();}catch{fail("CREATOR_POSTING_CREDENTIAL_UNAVAILABLE");}
  if(typeof key!=="string"||!/^[A-Za-z0-9._~+/=-]{1,4096}$/.test(key))fail("CREATOR_POSTING_CREDENTIAL_UNAVAILABLE");
  const endpoint=ORIGIN+"/json/2/"+model+"/"+method,body=JSON.stringify(args);
  if(body.length>24000)fail("CREATOR_POSTING_REQUEST_TOO_LARGE",400);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),options.timeoutMs??8000);
  try{
   const response=await send(endpoint,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},
    body,redirect:"error",cache:"no-store",credentials:"omit",signal:controller.signal});
   if(response.redirected||response.url&&response.url!==endpoint)fail("CREATOR_POSTING_REDIRECT_REJECTED");
   if(response.status!==200){await response.body?.cancel().catch(()=>{});fail(response.status===401||response.status===403?"CREATOR_POSTING_AUTH_UNAVAILABLE":"CREATOR_POSTING_NATIVE_UNAVAILABLE");}
   if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")||!response.body)fail("CREATOR_POSTING_RESPONSE_INVALID");
   const length=response.headers.get("content-length");
   if(length!==null&&(!/^\d+$/.test(length)||Number(length)>32768))fail("CREATOR_POSTING_RESPONSE_TOO_LARGE");
   const stream=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
   try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.length;
    if(size>32768)fail("CREATOR_POSTING_RESPONSE_TOO_LARGE");chunks.push(value);}}
   finally{await stream.cancel().catch(()=>{});stream.releaseLock();}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{fail("CREATOR_POSTING_RESPONSE_INVALID");}
  }catch(error){if(error instanceof CommerceError)throw error;fail(controller.signal.aborted?"CREATOR_POSTING_TIMEOUT":"CREATOR_POSTING_OUTCOME_UNKNOWN");}
  finally{clearTimeout(timer);controller.abort();}
 }
async function post(value:CreatorNativePostingRequest):Promise<CreatorNativePostingResult>{
  const request=await validateCreatorNativePostingRequest(value);
  const result=await call("ir.actions.server","run",{ids:[options.actionId],context:{...CONTEXT,
   active_model:"res.company",active_id:1,active_ids:[1],tngo_creator_invoice:request}});
  return validateCreatorNativePostingResult(result,request);
 }
 async function observe(value:CreatorNativePostingRequest):Promise<{result:CreatorNativePostingResult|null;evidenceSha256:string}>{
  const request=await validateCreatorNativePostingRequest(value),reads:{model:string;method:string;args:Record<string,unknown>;result:unknown}[]=[];
  async function read(model:string,method:string,args:Record<string,unknown>){
   const result=await call(model,method,args);reads.push({model,method,args,result:structuredClone(result)});return result;
  }
  function one(result:unknown,id:number,fields:string[]){
   if(!Array.isArray(result)||result.length!==1||!object(result[0])||result[0].id!==id
    ||Object.keys(result[0]).some(key=>!fields.includes(key))||fields.some(key=>!Object.hasOwn(result[0],key)))fail("CREATOR_POSTING_NATIVE_CHANGED");
   return result[0];
  }
  const args={domain:[["company_id","=",1],["website_id","=",1],["x_tngo_creator_invoice_id","=",request.source.invoiceId]],
   fields:MOVE_FIELDS,limit:2,order:"id asc",context:CONTEXT};
  const found=await read("account.move","search_read",args);
  if(!Array.isArray(found)||found.length>1||found.some(v=>!object(v)||!positive(v.id)))fail("CREATOR_POSTING_NATIVE_CHANGED");
  if(!found.length){
   if(!same(await call("account.move","search_read",args),found))fail("CREATOR_POSTING_NATIVE_CHANGED");
   return {result:null,evidenceSha256:await sha256Hex(creatorPostingCanonical(reads))};
  }
  const invoice=one(found,found[0].id,MOVE_FIELDS),receipt=invoice.x_tngo_creator_posting_receipt;
  if(!object(receipt)||Object.keys(receipt).sort().join(" ")!=="request result"||!same(receipt.request,request))fail("CREATOR_POSTING_NATIVE_CHANGED");
  const result=validateCreatorNativePostingResult(receipt.result,request);
  if(invoice.id!==result.nativeInvoiceId||ref(invoice.company_id)!==1||ref(invoice.website_id)!==1
   ||ref(invoice.partner_id)!==result.partnerId||ref(invoice.currency_id)!==result.currencyId||invoice.state!=="posted"
   ||invoice.move_type!=="out_invoice"||invoice.ref!==request.reference||ref(invoice.journal_id)!==request.config.journalId||invoice.reversed_entry_id!==false||invoice.x_tngo_creator_invoice_id!==request.source.invoiceId
   ||invoice.amount_total!==100||invoice.amount_tax!==0||!Array.isArray(invoice.invoice_line_ids)
   ||invoice.invoice_line_ids.length!==1||!positive(invoice.invoice_line_ids[0])||!Array.isArray(invoice.line_ids)
   ||invoice.line_ids.length!==2||invoice.line_ids.some(id=>!positive(id))||new Set(invoice.line_ids).size!==2||!invoice.line_ids.includes(invoice.invoice_line_ids[0]))fail("CREATOR_POSTING_NATIVE_CHANGED");
  const lineId=invoice.invoice_line_ids[0],line=one(await read("account.move.line","read",{ids:[lineId],fields:LINE_FIELDS,context:CONTEXT}),lineId,LINE_FIELDS);
  if(ref(line.company_id)!==1||ref(line.move_id)!==result.nativeInvoiceId||ref(line.partner_id)!==result.partnerId
   ||ref(line.currency_id)!==result.currencyId||ref(line.product_id)!==result.productId||ref(line.account_id)!==request.config.incomeAccountId
   ||line.quantity!==1||line.price_unit!==100||line.price_subtotal!==100||line.price_total!==100
   ||line.display_type!=="product"||!Array.isArray(line.tax_ids)||line.tax_ids.length!==0
   ||line.amount_currency!==-100||typeof line.balance!=="number"||!Number.isFinite(line.balance)||line.balance>=0)fail("CREATOR_POSTING_NATIVE_CHANGED");
  const termId=invoice.line_ids.find(id=>id!==lineId) as number;
  const termFields=["id","company_id","move_id","partner_id","currency_id","account_id","display_type","balance","amount_currency"];
  const term=one(await read("account.move.line","read",{ids:[termId],fields:termFields,context:CONTEXT}),termId,termFields);
  if(ref(term.company_id)!==1||ref(term.move_id)!==result.nativeInvoiceId||ref(term.partner_id)!==result.partnerId
   ||ref(term.currency_id)!==result.currencyId||ref(term.account_id)!==request.config.receivableAccountId
   ||term.display_type!=="payment_term"||term.amount_currency!==100||term.balance!==-Number(line.balance))fail("CREATOR_POSTING_NATIVE_CHANGED");
  const partnerFields=["id","company_id","active","x_tngo_creator_account"];
  const partner=one(await read("res.partner","read",{ids:[result.partnerId],fields:partnerFields,context:CONTEXT}),result.partnerId,partnerFields);
  if(ref(partner.company_id)!==1||partner.active!==true||partner.x_tngo_creator_account!==request.source.accountUserId)fail("CREATOR_POSTING_NATIVE_CHANGED");
  for(const r of reads)if(!same(await call(r.model,r.method,r.args),r.result))fail("CREATOR_POSTING_NATIVE_CHANGED");
  return {result,evidenceSha256:await sha256Hex(creatorPostingCanonical(reads))};
 }
 async function verifyDescriptor(value:CreatorPostingDescriptor){
  const descriptor=parseCreatorPostingDescriptor(value);
  if(descriptor.actionId!==options.actionId)fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  const reads:{model:string;method:string;args:Record<string,unknown>;result:unknown}[]=[];
  async function read(model:string,method:string,args:Record<string,unknown>){
   const result=await call(model,method,args);reads.push({model,method,args,result:structuredClone(result)});return result;
  }
  function one(value:unknown,id:number,keys:string[]){
   if(!Array.isArray(value)||value.length!==1||!object(value[0])||value[0].id!==id
    ||Object.keys(value[0]).sort().join(" ")!==[...keys].sort().join(" "))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
   return value[0];
  }
  async function xmlid(module:string,name:string,model:string){
   const keys=["id","model","res_id"],value=await read("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name]],fields:keys,limit:2,order:"id asc",context:CONTEXT});
   if(!Array.isArray(value)||value.length!==1||!object(value[0])||!positive(value[0].id))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
   const row=one(value,value[0].id,keys);if(row.model!==model||!positive(row.res_id))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);return row.res_id;
  }
  const actionId=await xmlid("tngo_creator_billing_online","post_test_creator_invoice","ir.actions.server");
  const companyModel=await xmlid("base","model_res_company","ir.model"),systemGroup=await xmlid("base","group_system","res.groups");
  if(actionId!==descriptor.actionId)fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  const keys=["id","model_id","group_ids","state","code"],a=one(await read("ir.actions.server","read",{ids:[actionId],fields:keys,context:CONTEXT}),actionId,keys);
  if(ref(a.model_id)!==companyModel||a.state!=="code"||!same(a.group_ids,[systemGroup])||typeof a.code!=="string"
   ||await sha256Hex(a.code.trim())!==descriptor.actionCodeSha256)fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  const ckeys=["id","x_tngo_creator_test_config"],c=one(await read("res.company","read",{ids:[1],fields:ckeys,context:CONTEXT}),1,ckeys);
  if(!same(c.x_tngo_creator_test_config,descriptor.config))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  const wkeys=["id","company_id"],w=one(await read("website","read",{ids:[1],fields:wkeys,context:CONTEXT}),1,wkeys);
  if(ref(w.company_id)!==1)fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  for(const item of reads)if(!same(await call(item.model,item.method,item.args),item.result))fail("CREATOR_POSTING_DESCRIPTOR_CHANGED",409);
  return {descriptor,evidenceSha256:await sha256Hex(creatorPostingCanonical(reads))};
 }
 return {post,observe,verifyDescriptor,async lookup(request:CreatorNativePostingRequest){return (await observe(request)).result;}};
}
