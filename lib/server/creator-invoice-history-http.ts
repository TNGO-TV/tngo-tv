import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { getCustomerNativeInvoiceHistory } from "./odoo-native-invoices";
import {CommerceError} from "../domain/commerce-policy";
import {requireSameOrigin} from "./request";
import {readOdooBridgeJson,OdooBridgeBodyError} from "./odoo-bridge-body";
import type {createCreatorTestCopyApplication} from "./creator-test-copy-application";
type Application=Awaited<ReturnType<typeof createCreatorTestCopyApplication>>;
type Options={getDatabase?:()=>D1DatabaseSession;compose?:(db:D1DatabaseSession,origin:string)=>Promise<Application>};
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer"};
export function createCreatorInvoiceHistoryHttp(options:Options={}){
 const database=options.getDatabase??(()=>getD1().withSession("first-primary")),compose=options.compose;
 async function GET(request:Request){
 const user=getCustomerContext()?.user;
 if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
 if(new URL(request.url).search)return Response.json({code:"INVALID_INVOICE_QUERY"},{status:400,headers});
 try{const db=database();if(compose){const runtime=await compose(db,new URL(request.url).origin);if(runtime.origin!==new URL(request.url).origin)throw new CommerceError("ORIGIN_FORBIDDEN",403);return Response.json(await runtime.invoiceHistory(),{headers});}
  return Response.json(await getCustomerNativeInvoiceHistory(db,user.accountUserId),{headers});}
 catch{return Response.json({code:"INVOICE_HISTORY_UNAVAILABLE"},{status:503,headers});}
}

 async function POST(request:Request){
  if(!getCustomerContext()?.user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
  const denied=requireSameOrigin(request);if(denied)return denied;
  if(new URL(request.url).search)return Response.json({code:"INVALID_INVOICE_QUERY"},{status:400,headers});
  try{
   const input=await readOdooBridgeJson(request,2048);
   if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).sort().join(" ")!=="action invoiceId")throw new CommerceError("INVALID_INVOICE_REQUEST");
   const value=input as Record<string,unknown>;
   if(value.action!=="observe_native"||typeof value.invoiceId!=="string"||!/^in_[A-Za-z0-9_]{1,180}$/.test(value.invoiceId))throw new CommerceError("INVALID_INVOICE_REQUEST");
   if(!compose)throw new CommerceError("CREATOR_INVOICE_OBSERVATION_NOT_CONFIGURED",503);
   const runtime=await compose(database(),new URL(request.url).origin);if(runtime.origin!==new URL(request.url).origin)throw new CommerceError("ORIGIN_FORBIDDEN",403);
   return Response.json(await runtime.observeInvoice(value.invoiceId),{headers});
  }catch(error){return Response.json({code:error instanceof CommerceError||error instanceof OdooBridgeBodyError?error.code:"INVOICE_OBSERVATION_UNAVAILABLE"},{status:error instanceof CommerceError?error.status:error instanceof OdooBridgeBodyError?(error.code==="PAYLOAD_TOO_LARGE"?413:400):503,headers});}
 }
 return {GET,POST};
}
