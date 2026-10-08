import { merchandiseRequest } from "../../../../../../lib/server/merchandise-http";
import { CommerceError } from "../../../../../../lib/domain/commerce-policy";
type Context={params:Promise<{orderId:string}>};
export async function GET(request:Request,context:Context){const {orderId}=await context.params;return merchandiseRequest(request,(service,account)=>service.getOrder(account,orderId));}
export async function POST(request:Request,context:Context){
 const {orderId}=await context.params;
 return merchandiseRequest(request,(service,account,input)=>{
  if(!input||typeof input!=="object"||Array.isArray(input))throw new CommerceError("INVALID_MERCHANDISE_REQUEST");
  const {action,...rest}=input as Record<string,unknown>;
  if(action==="checkout")return service.checkout(account,orderId,rest);
  if(action==="refresh")return service.refresh(account,orderId,rest);
  if(action==="delivery_options")return service.delivery(account,orderId,rest,"options");
  if(action==="delivery_rate")return service.delivery(account,orderId,rest,"rate");
  if(action==="delivery_confirm")return service.delivery(account,orderId,rest,"confirm");
  throw new CommerceError("INVALID_ORDER_ACTION");
 });
}
