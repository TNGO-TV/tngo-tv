import { merchandiseRequest } from "../../../../../../../lib/server/merchandise-http";
type Context={params:Promise<{orderId:string}>};
export async function POST(request:Request,context:Context){
 const {orderId}=await context.params;
 return merchandiseRequest(request,async(service,account,input)=>{
  const document=await service.invoiceDocument(account,orderId,input);
  return new Response(document.bytes,{headers:{
   "content-type":"application/pdf",
   "content-disposition":'attachment; filename="'+document.filename+'"',
   "content-length":String(document.bytes.byteLength),
   "x-content-type-options":"nosniff",
   "content-security-policy":"default-src 'none'; sandbox",
   "cache-control":"private, no-store",
   "referrer-policy":"no-referrer",
  }});
 });
}
