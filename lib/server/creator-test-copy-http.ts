import {CommerceError} from "../domain/commerce-policy";
import {createCreatorTestCopyApplication,type CreatorTestCopyApplicationOptions} from "./creator-test-copy-application";
import {createCreatorSubscriptionHttp} from "./creator-subscription-http";
import {createCreatorInvoiceHistoryHttp} from "./creator-invoice-history-http";
import {createCreatorInvoiceDocumentHttp} from "./creator-invoice-document-http";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
/** Isolated HTTP entry for the actual account handlers. Only trusted server bindings;
 * no request-selected database, native IDs, credentials or production fallback. */
export function createCreatorTestCopyHttp(options:CreatorTestCopyApplicationOptions){
 if(typeof window!=="undefined")throw new CommerceError("SERVER_ONLY",403);
 const bound={...options,invoiceMappings:{get:options.invoiceMappings.get.bind(options.invoiceMappings)}};
 const db=bound.db,origin=bound.origin;
 let url:URL;try{url=new URL(origin);}catch{throw new CommerceError("CREATOR_TEST_COPY_CONFIGURATION_INVALID",503);}
 if(url.protocol!=="https:"||url.origin!==origin)throw new CommerceError("CREATOR_TEST_COPY_CONFIGURATION_INVALID",503);
 const getDatabase=()=>db as D1DatabaseSession;
 const compose=async(database:D1DatabaseSession,requestOrigin:string)=>{
  if(database!==db||requestOrigin!==origin)throw new CommerceError("CREATOR_TEST_COPY_BINDING_UNAVAILABLE",503);
  return createCreatorTestCopyApplication(bound);
 };
 const subscription=createCreatorSubscriptionHttp({getDatabase,compose}),invoices=createCreatorInvoiceHistoryHttp({getDatabase,compose});
 return async function dispatch(request:Request){
  const target=new URL(request.url);
  if(target.origin!==origin)return Response.json({code:"ORIGIN_FORBIDDEN"},{status:403,headers});
  if(target.pathname==="/api/account/subscription"){
   if(request.method==="GET")return subscription.GET(request);
   if(request.method==="POST")return subscription.POST(request);
   return Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{...headers,allow:"GET, POST"}});
  }
  if(target.pathname==="/api/account/invoices"){
   if(request.method==="GET")return invoices.GET(request);
   if(request.method==="POST")return invoices.POST(request);
   return Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{...headers,allow:"GET, POST"}});
  }
  const document=/^\/api\/account\/invoices\/((?:in_[A-Za-z0-9_]{1,180}|native_copy_invoice_[a-f0-9]{64}))\/document$/.exec(target.pathname);
  if(document){
   if(request.method!=="POST")return Response.json({code:"METHOD_NOT_ALLOWED"},{status:405,headers:{...headers,allow:"POST"}});
   return createCreatorInvoiceDocumentHttp({db,download:async(_account,invoiceId)=>(await compose(getDatabase(),target.origin)).downloadInvoice(invoiceId)})(request,document[1]);
  }
  return Response.json({code:"NOT_FOUND"},{status:404,headers});
 };
}
