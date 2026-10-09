import {getD1} from "../../../../db";
import {createCreatorInvoiceHistoryHttp} from "../../../../lib/server/creator-invoice-history-http";
import {getCustomerContext} from "../../../../lib/server/customer-context";
import {testSiteCreatorBilling,workerSettings} from "../../../../lib/server/test-site-billing";
import {CommerceError} from "../../../../lib/domain/commerce-policy";
const standard=createCreatorInvoiceHistoryHttp();
// Test site only: the invoice list first records paid Creator invoices in the Odoo test copy.
const testSite=createCreatorInvoiceHistoryHttp({compose:async(db,origin)=>{
 const billing=testSiteCreatorBilling(workerSettings(),origin,db),user=getCustomerContext()?.user;
 if(!billing||!user)throw new CommerceError("CREATOR_INVOICE_OBSERVATION_NOT_CONFIGURED",503);
 return {origin,invoiceHistory:()=>billing.invoiceHistory(user.accountUserId),observeInvoice:(invoiceId:string)=>billing.syncInvoice(user.accountUserId,invoiceId)} as never;
}});
export function GET(request:Request){
 const test=testSiteCreatorBilling(workerSettings(),new URL(request.url).origin,getD1().withSession("first-primary"));
 return (test?testSite:standard).GET(request);
}
export function POST(request:Request){
 const test=testSiteCreatorBilling(workerSettings(),new URL(request.url).origin,getD1().withSession("first-primary"));
 if(!test)return Response.json({code:"NOT_FOUND"},{status:404,headers:{"cache-control":"private, no-store"}});
 return testSite.POST(request);
}
