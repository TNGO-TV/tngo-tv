import {CommerceError} from "../domain/commerce-policy";
import {sha256Hex} from "./crypto";
import type {CreatorInvoiceSource} from "./odoo-creator-invoice-source";
import type {CreatorInvoiceMapping,NativeInvoiceObservation} from "./odoo-native-invoice-reader";
export const MAX_CREATOR_INVOICE_BYTES=4*1024*1024;
export type CreatorDocumentRead={model:"account.move"|"ir.attachment";method:"read";args:{ids:number[];fields:string[];context:{allowed_company_ids:[1];website_id:1;active_test:false}}};
type Row=Record<string,unknown>;
export const CREATOR_DOCUMENT_MOVE_FIELDS=["id","company_id","website_id","partner_id","currency_id","move_type","state","invoice_pdf_report_id","write_date"];
export const CREATOR_DOCUMENT_ATTACHMENT_FIELDS=["id","company_id","res_model","res_id","type","url","public","mimetype","file_size","checksum","write_date"];
function fail(code:string,status=409):never{throw new CommerceError(code,status);}
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const ref=(v:unknown):number|null=>positive(v)?v:Array.isArray(v)&&positive(v[0])?v[0]:null;
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function revision(value:unknown){
 if(typeof value!=="string"||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?$/.test(value))fail("CREATOR_DOCUMENT_CHANGED");
 const date=new Date(value.replace(" ","T")+"Z");
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,19)!==value.slice(0,19).replace(" ","T")||date.getTime()>Date.now()+300000)fail("CREATOR_DOCUMENT_CHANGED");
}
export function createCreatorInvoiceDocumentReader(options:{
 read:(request:CreatorDocumentRead)=>Promise<unknown>;
 mappings:{get(invoiceId:string):Promise<CreatorInvoiceMapping|null>};
 invoices:{get(source:CreatorInvoiceSource):Promise<NativeInvoiceObservation|null>};
}){
 if(typeof window!=="undefined")fail("SERVER_ONLY",403);
 return {async get(source:CreatorInvoiceSource,expected:NativeInvoiceObservation){
  const mapping=await options.mappings.get(source.invoiceId),before=await options.invoices.get(source);
  if(!mapping||!before||before.state!=="posted")fail("CREATOR_DOCUMENT_NOT_POSTED",409);
  if(before.nativeInvoiceId!==expected.nativeInvoiceId||before.mappingSha256!==expected.mappingSha256||before.sourceSha256!==expected.sourceSha256
   ||await sha256Hex(JSON.stringify(mapping))!==expected.mappingSha256)fail("CREATOR_DOCUMENT_CHANGED");
  async function read(model:CreatorDocumentRead["model"],id:number,fields:string[]){
   const result=await options.read({model,method:"read",args:{ids:[id],fields,context:{allowed_company_ids:[1],website_id:1,active_test:false}}});
   if(!Array.isArray(result)||result.length!==1||!result[0]||typeof result[0]!=="object"||result[0].id!==id)fail("CREATOR_DOCUMENT_UNAVAILABLE",404);
   return result[0] as Row;
  }
  const invoice=await read("account.move",mapping.nativeInvoiceId,CREATOR_DOCUMENT_MOVE_FIELDS);
  if(ref(invoice.company_id)!==1||ref(invoice.website_id)!==1||ref(invoice.partner_id)!==mapping.partnerId||ref(invoice.currency_id)!==mapping.currencyId
   ||invoice.move_type!=="out_invoice"||invoice.state!=="posted")fail("CREATOR_DOCUMENT_CHANGED");
  revision(invoice.write_date);
  const attachmentId=ref(invoice.invoice_pdf_report_id);if(!attachmentId)fail("CREATOR_DOCUMENT_UNAVAILABLE",404);
  const attachment=await read("ir.attachment",attachmentId,CREATOR_DOCUMENT_ATTACHMENT_FIELDS);
  if(ref(attachment.company_id)!==1||attachment.res_model!=="account.move"||attachment.res_id!==mapping.nativeInvoiceId
   ||attachment.type!=="binary"||attachment.url!==false||attachment.public!==false||attachment.mimetype!=="application/pdf"
   ||typeof attachment.checksum!=="string"||!/^[a-f0-9]{40}$/.test(attachment.checksum))fail("CREATOR_DOCUMENT_CHANGED");
  revision(attachment.write_date);
  if(!positive(attachment.file_size))fail("CREATOR_DOCUMENT_INVALID",503);
  if(attachment.file_size>MAX_CREATOR_INVOICE_BYTES)fail("CREATOR_DOCUMENT_TOO_LARGE",413);
  const content=await read("account.move",mapping.nativeInvoiceId,[...CREATOR_DOCUMENT_MOVE_FIELDS,"invoice_pdf_report_file"]);
  const project=(v:Row,fields:string[])=>fields.map(key=>v[key]);
  if(!same(project(content,CREATOR_DOCUMENT_MOVE_FIELDS),project(invoice,CREATOR_DOCUMENT_MOVE_FIELDS)))fail("CREATOR_DOCUMENT_CHANGED");
  const encoded=content.invoice_pdf_report_file;
  if(typeof encoded!=="string"||!encoded||encoded.length>Math.ceil(MAX_CREATOR_INVOICE_BYTES/3)*4||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))fail("CREATOR_DOCUMENT_INVALID",503);
  let decoded:string;try{decoded=atob(encoded);}catch{fail("CREATOR_DOCUMENT_INVALID",503);}
  if(btoa(decoded)!==encoded||decoded.length!==attachment.file_size||!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(decoded)||!/[\r\n]%%EOF\s*$/.test(decoded.slice(-1024)))fail("CREATOR_DOCUMENT_INVALID",503);
  const bytes=Uint8Array.from(decoded,char=>char.charCodeAt(0));
  const checksum=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-1",bytes)),value=>value.toString(16).padStart(2,"0")).join("");
  if(checksum!==attachment.checksum)fail("CREATOR_DOCUMENT_CHANGED");
  // Existing native SHA-1 checks content consistency; it is not a PDF signature/safety claim.
  if(!same(await read("account.move",mapping.nativeInvoiceId,CREATOR_DOCUMENT_MOVE_FIELDS),invoice)
   ||!same(await read("ir.attachment",attachmentId,CREATOR_DOCUMENT_ATTACHMENT_FIELDS),attachment))fail("CREATOR_DOCUMENT_CHANGED");
  const after=await options.invoices.get(source);
  if(!after||after.state!=="posted"||after.nativeInvoiceId!==before.nativeInvoiceId||after.mappingSha256!==before.mappingSha256||after.sourceSha256!==before.sourceSha256
   ||!same(await options.mappings.get(source.invoiceId),mapping))fail("CREATOR_DOCUMENT_CHANGED");
  return {bytes,filename:"tngo-creator-test-invoice-"+source.invoiceId+".pdf"};
 }};
}
