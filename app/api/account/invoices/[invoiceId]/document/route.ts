import {getD1} from "../../../../../../db";
import {createCreatorInvoiceDocumentHttp} from "../../../../../../lib/server/creator-invoice-document-http";
import {testSiteCreatorBilling,workerSettings} from "../../../../../../lib/server/test-site-billing";
export async function POST(request:Request,context:{params:Promise<{invoiceId:string}>}){
 const {invoiceId}=await context.params,db=getD1().withSession("first-primary");
 const billing=testSiteCreatorBilling(workerSettings(),new URL(request.url).origin,db);
 return createCreatorInvoiceDocumentHttp({db,...(billing?{download:billing.download}:{})})(request,invoiceId);
}
