import {getD1} from "../../../../../../db";
import {createCreatorInvoiceDocumentHttp} from "../../../../../../lib/server/creator-invoice-document-http";
export async function POST(request:Request,context:{params:Promise<{invoiceId:string}>}){
 const {invoiceId}=await context.params;
 return createCreatorInvoiceDocumentHttp({db:getD1().withSession("first-primary")})(request,invoiceId);
}
