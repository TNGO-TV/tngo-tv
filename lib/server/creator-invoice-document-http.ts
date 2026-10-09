import {CommerceError} from "../domain/commerce-policy";
import {getCustomerContext} from "./customer-context";
import {createCreatorInvoiceDocuments} from "./creator-invoice-documents";
import {requireSameOrigin} from "./request";
const headers={"cache-control":"private, no-store","referrer-policy":"no-referrer","x-content-type-options":"nosniff"};
export function createCreatorInvoiceDocumentHttp(options:Parameters<typeof createCreatorInvoiceDocuments>[0]&{download?:(account:string,invoiceId:string)=>ReturnType<ReturnType<typeof createCreatorInvoiceDocuments>["download"]>}){
 const download=options.download??createCreatorInvoiceDocuments(options).download;
 return async function POST(request:Request,invoiceId:string){
  const user=getCustomerContext()?.user;
  if(!user)return Response.json({code:"ACCOUNT_REQUIRED"},{status:401,headers});
  try{
   if(requireSameOrigin(request))throw new CommerceError("ORIGIN_FORBIDDEN",403);
   if(request.method!=="POST"||new URL(request.url).search||request.headers.get("content-length")&&!/^0$/.test(request.headers.get("content-length")!))throw new CommerceError("CREATOR_DOCUMENT_REQUEST_INVALID",400);
   // Workers give even an empty POST a body stream; only actual content is refused.
   if(request.body!==null&&(await request.arrayBuffer()).byteLength>0)throw new CommerceError("CREATOR_DOCUMENT_REQUEST_INVALID",400);
   const document=await download(user.accountUserId,invoiceId);
   return new Response(document.bytes,{headers:{...headers,"content-type":"application/pdf","content-length":String(document.bytes.byteLength),
    "content-disposition":'attachment; filename="'+document.filename+'"',"content-security-policy":"default-src 'none'; sandbox"}});
  }catch(error){
   const known=error instanceof CommerceError;
   return Response.json({code:known?error.code:"CREATOR_DOCUMENT_UNAVAILABLE"},{status:known?error.status:503,headers});
  }
 };
}
