import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {createCommittedCreatorInvoiceSource} from "./odoo-creator-invoice-source";
import {getCommittedNativeCreatorInvoiceReceipt} from "./odoo-native-invoices";
import type {createCreatorInvoiceDocumentReader} from "./creator-invoice-document-reader";
type Database=D1Database|D1DatabaseSession;
export function createCreatorInvoiceDocuments(options:{db:Database;reader?:ReturnType<typeof createCreatorInvoiceDocumentReader>}){
 const sourceReader=createCommittedCreatorInvoiceSource({db:options.db});
 return {async download(account:string,invoiceId:string){
  const permitted=()=>getCustomerContext()?.user?.accountUserId===account&&getCustomerContext()?.user?.provider==="clerk";
  if(typeof window!=="undefined"||!permitted()||!/^clerk:user_[A-Za-z0-9]{1,180}$/.test(account))throw new CommerceError("ACCOUNT_REQUIRED",401);
  if(typeof invoiceId!=="string"||!/^in_[A-Za-z0-9_]{1,180}$/.test(invoiceId))throw new CommerceError("CREATOR_INVOICE_NOT_FOUND",404);
  // Establish exact account ownership before consulting any native transport.
  const source=await sourceReader.get(invoiceId);
  if(!source||source.accountUserId!==account)throw new CommerceError("CREATOR_INVOICE_NOT_FOUND",404);
  const receipt=await getCommittedNativeCreatorInvoiceReceipt(options.db,invoiceId);
  if(!receipt||receipt.source.sourceSha256!==source.sourceSha256||receipt.source.accountUserId!==account
   ||receipt.source.subscriptionId!==source.subscriptionId)throw new CommerceError("CREATOR_DOCUMENT_RECONCILIATION_REQUIRED",409);
  if(receipt.native.state!=="posted")throw new CommerceError("CREATOR_DOCUMENT_NOT_POSTED",409);
  if(!options.reader)throw new CommerceError("CREATOR_DOCUMENTS_NOT_CONFIGURED",503);
  const document=await options.reader.get(source,receipt.native);
  if(!permitted()||JSON.stringify(await sourceReader.get(invoiceId))!==JSON.stringify(source)
   ||JSON.stringify(await getCommittedNativeCreatorInvoiceReceipt(options.db,invoiceId))!==JSON.stringify(receipt))
   throw new CommerceError("CREATOR_DOCUMENT_CHANGED",409);
  return document;
 }};
}
