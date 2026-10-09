import {CommerceError} from "../domain/commerce-policy";
import type {merchandiseRequest} from "./merchandise-http";
type Context={params:Promise<{orderId:string}>};
/** Shared route implementation used by both installed routes and isolated acceptance composition. */
export function createMerchandiseCustomerRoutes(dispatch:typeof merchandiseRequest){
 return {
 cart:{
  GET:(request:Request)=>dispatch(request,(service,account)=>service.cart(account)),
  PUT:(request:Request)=>dispatch(request,(service,account,input)=>service.saveCart(account,input)),
 },
 orders:{
  POST:(request:Request)=>dispatch(request,(service,account,input)=>service.prepare(account,input)),
  GET:(request:Request)=>dispatch(request,(service,account)=>service.orders(account)),
 },
 order:{
  GET:async(request:Request,context:Context)=>{const {orderId}=await context.params;return dispatch(request,(service,account)=>service.getOrder(account,orderId));},
  POST:async(request:Request,context:Context)=>{const {orderId}=await context.params;return dispatch(request,(service,account,input)=>{
   if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_MERCHANDISE_REQUEST");
   const {action,...rest}=input as Record<string,unknown>;
   if(action==="checkout")return service.checkout(account,orderId,rest);
   if(action==="refresh")return service.refresh(account,orderId,rest);
   if(action==="delivery_options")return service.delivery(account,orderId,rest,"options");
   if(action==="delivery_rate")return service.delivery(account,orderId,rest,"rate");
   if(action==="delivery_confirm")return service.delivery(account,orderId,rest,"confirm");
   throw new CommerceError("INVALID_ORDER_ACTION");
  });},
 },
 invoice:{POST:async(request:Request,context:Context)=>{const {orderId}=await context.params;return dispatch(request,async(service,account,input)=>{
  const document=await service.invoiceDocument(account,orderId,input);
  return new Response(document.bytes,{headers:{"content-type":"application/pdf","content-disposition":'attachment; filename="'+document.filename+'"',"content-length":String(document.bytes.byteLength),"x-content-type-options":"nosniff","content-security-policy":"default-src 'none'; sandbox","cache-control":"private, no-store","referrer-policy":"no-referrer"}});
 });}},
 };
}
