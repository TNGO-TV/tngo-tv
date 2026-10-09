import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {nativeInvoiceFixture} from "./odoo-native-invoice-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorDocumentFixture(t,{observe=true}={}){
 const f=await nativeInvoiceFixture(t),deps={...f.deps},control=Object.assign(f.control,{onDocumentRead:null,documentCalls:[],loseDocument:false});
 const bytes=Buffer.from("%PDF-1.7\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\\ntrailer<</Root 1 0 R>>\\n%%EOF\\n".replaceAll("\\n","\n"));
 const invoice=f.native.get("account.move:501"),attachment={id:901,company_id:[1,"TNGo"],res_model:"account.move",res_id:501,type:"binary",url:false,public:false,mimetype:"application/pdf",file_size:bytes.length,checksum:createHash("sha1").update(bytes).digest("hex"),write_date:invoice.write_date};
 Object.assign(invoice,{invoice_pdf_report_id:[901,"Invoice PDF"],invoice_pdf_report_file:{content:bytes.toString("base64"),size:bytes.length,filename:"native-invoice.pdf"}});f.native.set("ir.attachment:901",attachment);
 const prior=f.options.read;
 f.options.read=async request=>(await prior(request)).map(row=>Object.fromEntries(request.args.fields.map(key=>[key,row[key]])));
 if(observe)await f.observe();
 for(const file of ["lib/server/odoo-binary-value.ts","lib/server/creator-invoice-document-reader.ts","lib/server/creator-invoice-document-transport.ts","lib/server/creator-invoice-documents.ts","lib/server/creator-invoice-document-http.ts"])
  Object.assign(deps,await load(file,deps));
 const read=deps.createCreatorInvoiceDocumentTransport({getApiKey:async()=>"synthetic_document_key",fetch:async(url,init)=>{
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  const model=new URL(url).pathname.split("/")[3],args=JSON.parse(init.body),request={model,args};control.documentCalls.push(request);await control.onDocumentRead?.(request);
  if(control.loseDocument)throw Error("Synthetic native outage");
  return Response.json(args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean).map(row=>Object.fromEntries(args.fields.map(key=>[key,row[key]]))));
 }});
 const reader=deps.createCreatorInvoiceDocumentReader({read,mappings:f.options.mappings,invoices:f.reader});
 const service=deps.createCreatorInvoiceDocuments({db:f.db,reader}),POST=deps.createCreatorInvoiceDocumentHttp({db:f.db,reader});
 const download=()=>f.asUser(()=>service.download(f.user.accountUserId,f.remote.invoice.id));
 const request=(options={})=>new Request("https://tngo.tv/api/account/invoices/"+f.remote.invoice.id+"/document"+(options.query??""),{method:options.method??"POST",headers:{origin:options.origin??"https://tngo.tv"},...(options.body?{body:options.body}:{})});
 return {...f,deps,control,bytes,invoice,attachment,reader,service,POST,download,request};
}
