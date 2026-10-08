import test from "node:test";
import assert from "node:assert/strict";
import {creatorDocumentFixture} from "./support/creator-invoice-document-fixture.mjs";
test("current Creator invoice downloads only its exact private posted native report",async t=>{
 const f=await creatorDocumentFixture(t),document=await f.download();
 assert.deepEqual(Buffer.from(document.bytes),f.bytes);assert.equal(document.filename,"tngo-creator-test-invoice-"+f.remote.invoice.id+".pdf");
 assert.ok(f.control.documentCalls.every(call=>["account.move","ir.attachment"].includes(call.model)));
 assert.ok(f.control.documentCalls.every(call=>!call.args.fields.includes("datas")));
 const response=await f.asUser(()=>f.POST(f.request(),f.remote.invoice.id));
 assert.equal(response.status,200);assert.equal(response.headers.get("content-type"),"application/pdf");
 assert.equal(response.headers.get("cache-control"),"private, no-store");assert.match(response.headers.get("content-disposition"),/^attachment;/);
 assert.equal(response.headers.get("x-content-type-options"),"nosniff");assert.deepEqual(Buffer.from(await response.arrayBuffer()),f.bytes);
});
test("another exact account and signed-out requests receive no bytes or native reads",async t=>{
 const f=await creatorDocumentFixture(t);
 const other={...f.user,accountUserId:"clerk:user_otherdocument"};
 const response=await f.deps.withCustomerContext({user:other,clerkSessionPresent:true},()=>f.POST(f.request(),f.remote.invoice.id));
 assert.equal(response.status,404);assert.equal(f.control.documentCalls.length,0);
 const denied=await f.deps.withCustomerContext({user:null},()=>f.POST(f.request(),f.remote.invoice.id));
 assert.equal(denied.status,401);assert.equal(f.control.documentCalls.length,0);
});
for(const options of [{origin:"https://evil.test"},{query:"?model=ir.attachment"},{body:'{"nativeInvoiceId":999}'},{method:"GET"}])test("document API rejects browser scope/body/origin injection "+JSON.stringify(options),async t=>{
 const f=await creatorDocumentFixture(t),response=await f.asUser(()=>f.POST(f.request(options),f.remote.invoice.id));
 assert.ok([400,403].includes(response.status));assert.equal(f.control.documentCalls.length,0);
});
test("unconfigured native document transport fails closed after exact ownership and receipt checks",async t=>{
 const f=await creatorDocumentFixture(t),http=f.deps.createCreatorInvoiceDocumentHttp({db:f.db});
 const response=await f.asUser(()=>http(f.request(),f.remote.invoice.id));assert.equal(response.status,503);
 assert.equal((await response.json()).code,"CREATOR_DOCUMENTS_NOT_CONFIGURED");
});
for(const [field,value]of [["company_id",2],["res_model","res.partner"],["res_id",999],["type","url"],["url","https://evil.test/report"],["public",true],["mimetype","text/html"],["file_size",0],["file_size",4*1024*1024+1],["checksum","0".repeat(40)],["write_date","bad"]])test("attachment metadata rejects "+field,async t=>{
 const f=await creatorDocumentFixture(t);f.attachment[field]=value;await assert.rejects(f.download());
});
for(const [field,value]of [["state","draft"],["state","cancel"],["company_id",[2,"Other"]],["website_id",[2,"Other"]],["partner_id",[402,"Other"]],["amount_total",101],["invoice_pdf_report_id",false]])test("native invoice rejects current "+field+"="+JSON.stringify(value),async t=>{
 const f=await creatorDocumentFixture(t);f.invoice[field]=value;await assert.rejects(f.download());
});
for(const encoded of ["data:application/pdf;base64,AAAA","AAAA","%%%%","JVBERi0xLjcK","SGVsbG8="])test("invalid PDF report encoding/content rejected "+encoded,async t=>{
 const f=await creatorDocumentFixture(t);f.invoice.invoice_pdf_report_file=encoded;await assert.rejects(f.download());
});
test("attachment substitution after content read cannot release stale or foreign bytes",async t=>{
 const f=await creatorDocumentFixture(t);let seen=false;
 f.control.onDocumentRead=request=>{if(request.args.fields.includes("invoice_pdf_report_file"))seen=true;else if(seen&&request.model==="account.move")f.invoice.invoice_pdf_report_id=[902,"Replacement"];};
 await assert.rejects(f.download(),/DOCUMENT_CHANGED/);
});
test("native document reassignment during content retrieval is rejected",async t=>{
 const f=await creatorDocumentFixture(t);
 f.control.onDocumentRead=request=>{if(request.args.fields.includes("invoice_pdf_report_file"))f.attachment.res_id=999;};
 await assert.rejects(f.download(),/DOCUMENT_CHANGED/);
});
test("mapping revision change during download cannot release bytes",async t=>{
 const f=await creatorDocumentFixture(t);
 f.control.onDocumentRead=request=>{if(request.args.fields.includes("invoice_pdf_report_file"))f.control.mapping={...f.mapping,revision:2};};
 await assert.rejects(f.download(),/DOCUMENT_CHANGED/);
});
test("committed provider invoice change during download cannot release bytes",async t=>{
 const f=await creatorDocumentFixture(t);let changed=false;
 f.control.onDocumentRead=async request=>{if(!changed&&request.args.fields.includes("invoice_pdf_report_file")){changed=true;await f.refund(100);}};
 await assert.rejects(f.download(),/DOCUMENT_CHANGED/);
});
test("missing paired native receipt or current provider receipt fails before native document access",async t=>{
 const f=await creatorDocumentFixture(t);
 f.raw.prepare("DELETE FROM outbox_events WHERE topic='tngo.odoo.creator.native-invoice.inactive'").run();
 await assert.rejects(f.download(),/RECEIPT_UNAVAILABLE/);assert.equal(f.control.documentCalls.length,0);
});
test("native outage is sanitized and a later retry returns the exact same document",async t=>{
 const f=await creatorDocumentFixture(t);f.control.loseDocument=true;
 const response=await f.asUser(()=>f.POST(f.request(),f.remote.invoice.id));assert.equal(response.status,503);assert.doesNotMatch(await response.text(),/Synthetic|key/);
 f.control.loseDocument=false;assert.deepEqual(Buffer.from((await f.download()).bytes),f.bytes);
});

test("document transport rejects generic attachment contents, multiple IDs and foreign scope before credentials",async t=>{
 const f=await creatorDocumentFixture(t);let keys=0;
 const read=f.deps.createCreatorInvoiceDocumentTransport({getApiKey:async()=>{keys++;return "synthetic";},fetch:async()=>{throw Error("must not fetch");}});
 const good={model:"account.move",method:"read",args:{ids:[501],fields:["id"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
 for(const request of [{...good,method:"create"},{...good,model:"ir.attachment",args:{...good.args,fields:["datas"]}},
  {...good,args:{...good.args,ids:[501,502]}},{...good,args:{...good.args,context:{...good.args.context,website_id:2}}}]){
  await assert.rejects(read(request),/ODOO_READ_NOT_ALLOWED/);
 }
 assert.equal(keys,0);
});
test("document transport bounds content before decoding and rejects redirects and extra response fields",async t=>{
 const f=await creatorDocumentFixture(t),request={model:"account.move",method:"read",args:{ids:[501],fields:["id"],context:{allowed_company_ids:[1],website_id:1,active_test:false}}};
 for(const response of [
  ()=>new Response("[]",{headers:{"content-type":"application/json","content-length":"70000"}}),
  ()=>Response.json([{id:501,invoice_pdf_report_file:"unrequested"}]),
  ()=>new Response("",{status:302,headers:{location:"https://evil.test"}}),
 ]){
  const read=f.deps.createCreatorInvoiceDocumentTransport({getApiKey:async()=>"synthetic",fetch:async()=>response()});
  await assert.rejects(read(request),/ODOO_READ_/);
 }
});

test("native20 binary envelope accepts omitted filename and ignores unsafe provider filename",async t=>{
 for(const filename of [undefined,"../../foreign\\r\\nContent-Type: text/html"]){
  const f=await creatorDocumentFixture(t);
  f.invoice.invoice_pdf_report_file={content:f.bytes.toString("base64"),size:f.bytes.length,...(filename===undefined?{}:{filename})};
  const result=await f.download();assert.deepEqual(Buffer.from(result.bytes),f.bytes);
  assert.equal(result.filename,"tngo-creator-test-invoice-"+f.remote.invoice.id+".pdf");
 }
});
test("verified legacy base64 response remains compatible with the exact native attachment",async t=>{
 const f=await creatorDocumentFixture(t);f.invoice.invoice_pdf_report_file=f.bytes.toString("base64");
 assert.deepEqual(Buffer.from((await f.download()).bytes),f.bytes);
});
for(const mutation of ["size","missingSize","missingContent","extra","filename","content","array","sha256"])
 test("native20 binary envelope rejects malformed "+mutation,async t=>{
  const f=await creatorDocumentFixture(t),value=f.invoice.invoice_pdf_report_file;
  if(mutation==="size")value.size++;
  if(mutation==="missingSize")delete value.size;
  if(mutation==="missingContent")delete value.content;
  if(mutation==="extra")value.url="https://evil.test/report";
  if(mutation==="filename")value.filename={content:"foreign"};
  if(mutation==="content")value.content={content:value.content};
  if(mutation==="array")f.invoice.invoice_pdf_report_file=[value];
  // BinaryValue's SHA256 is distinct from ir.attachment's actual SHA1 field.
  if(mutation==="sha256")f.attachment.checksum="a".repeat(64);
  await assert.rejects(f.download());
 });
test("native20 report content and metadata size drift cannot release mismatched PDF",async t=>{
 const f=await creatorDocumentFixture(t);let seen=false;
 f.control.onDocumentRead=request=>{if(request.args.fields.includes("invoice_pdf_report_file")&&!seen){seen=true;f.invoice.invoice_pdf_report_file.size++;}};
 await assert.rejects(f.download(),/DOCUMENT_INVALID/);
});
