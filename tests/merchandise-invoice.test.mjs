import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {load} from "./helpers/studios-fixture.mjs";
import {merchandiseFixture as fixture,account,other} from "./support/merchandise-fixture.mjs";
async function ready(t,credit=false){
 const f=await fixture(t);await f.save();let order=await f.prepare();
 order=await f.service.checkout(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 await f.paid();const document=f.attachInvoice();
 if(credit){await f.refund();f.attachInvoice(401);}
 order=await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});
 return {f,order,document,input:{accountScope:order.accountScope,expectedVersion:order.version,documentKey:"invoice-1"}};
}
test("verified invoice and credit-note PDFs use exact private account documents without native writes",async t=>{
 const {f,order,document,input}=await ready(t,true),writes=f.calls.filter(c=>c.method==="create").length;
 assert.deepEqual(order.documents,[{key:"invoice-1",label:"Invoice 1",kind:"invoice"},{key:"credit-1",label:"Credit note 1",kind:"credit"}]);
 const result=await f.service.invoiceDocument(account,order.orderId,input);
 assert.deepEqual(Buffer.from(result.bytes),document.bytes);assert.equal(result.filename,"tngo-test-invoice-1.pdf");
 assert.equal((await f.service.invoiceDocument(account,order.orderId,{...input,documentKey:"credit-1"})).filename,"tngo-test-credit-1.pdf");
 assert.equal(f.calls.filter(c=>c.method==="create").length,writes);
 assert.equal(f.calls.some(c=>c.model==="ir.attachment"&&c.args.fields?.some(field=>["datas","raw","access_token"].includes(field))),false);
 assert.doesNotMatch(JSON.stringify(order.documents),/attachment|native|400|401|partner|checksum|url/);
 assert.equal((await f.service.getOrder(account,order.orderId)).version,order.version);
});
test("account switch, foreign order, stale version and arbitrary selectors reject before native reads",async t=>{
 const {f,order,input}=await ready(t),before=f.calls.length,foreign=await f.service.cart(other);
 for(const [actor,value,code] of [
  [other,input,"ACCOUNT_CHANGED"],[other,{...input,accountScope:foreign.accountScope},"ORDER_NOT_FOUND"],
  [account,{...input,expectedVersion:order.version-1},"ORDER_CHANGED"],
  [account,{...input,documentKey:"invoice-400"},"INVOICE_DOCUMENT_NOT_FOUND"],
  [account,{...input,documentKey:"invoice-2"},"INVOICE_DOCUMENT_NOT_FOUND"],
  [account,{...input,documentKey:"credit-1"},"INVOICE_DOCUMENT_NOT_FOUND"],
  [account,{...input,attachmentId:900},"INVALID_MERCHANDISE_REQUEST"],
 ])await assert.rejects(f.service.invoiceDocument(actor,order.orderId,value),{code});
 assert.equal(f.calls.length,before);
 await assert.rejects(f.api.createMerchandiseCommerce({db:f.db}).invoiceDocument(account,order.orderId,input),{code:"NATIVE_DOCUMENTS_NOT_CONFIGURED"});
 assert.equal(f.calls.length,before);
});
test("invoice payment, scope and exact attachment boundaries cannot be substituted",async t=>{
 for(const [name,mutate] of [
  ["invoice company",s=>s.document.invoice.company_id=2],["invoice partner",s=>s.document.invoice.partner_id=999],
  ["unposted invoice",s=>s.document.invoice.state="draft"],["unpaid invoice",s=>s.document.invoice.payment_state="not_paid"],
  ["unlinked order",s=>s.f.records["sale.order"][0].invoice_ids=[]],
  ["missing dedicated PDF",s=>s.document.invoice.invoice_pdf_report_id=false],
  ["attachment company",s=>s.document.attachment.company_id=2],["attachment invoice",s=>s.document.attachment.res_id=999],
  ["attachment model",s=>s.document.attachment.res_model="res.partner"],["public attachment",s=>s.document.attachment.public=true],
  ["URL attachment",s=>s.document.attachment.type="url"],["attachment URL",s=>s.document.attachment.url="https://foreign.fixture.test/file.pdf"],
  ["HTML mimetype",s=>s.document.attachment.mimetype="text/html"],
  ["oversize document",s=>s.document.attachment.file_size=s.f.domain.MAX_MERCHANDISE_INVOICE_BYTES+1],
 ])await t.test(name,async t=>{
  const s=await ready(t);mutate(s);const {f,order,input}=s;
  await assert.rejects(f.service.invoiceDocument(account,order.orderId,input));
  assert.equal(f.calls.some(c=>c.args.fields?.includes("invoice_pdf_report_file")),false);
  assert.equal((await f.service.getOrder(account,order.orderId)).version,order.version);
 });
});
test("PDF bytes require canonical base64, exact size, signature and recorded checksum",async t=>{
 for(const [name,mutate] of [
  ["bad base64",d=>d.invoice.invoice_pdf_report_file="not base64"],
  ["size mismatch",d=>d.attachment.file_size++],["checksum mismatch",d=>d.attachment.checksum="0".repeat(40)],
  ["invalid signature",d=>replaceBytes(d,"<html>not an invoice PDF</html>")],
  ["missing EOF",d=>replaceBytes(d,"%PDF-1.7\nunfinished")],
 ])await t.test(name,async t=>{
  const {f,order,document,input}=await ready(t);mutate(document);
  await assert.rejects(f.service.invoiceDocument(account,order.orderId,input));
  assert.equal((await f.service.getOrder(account,order.orderId)).version,order.version);
 });
});
function replaceBytes(document,text){
 const bytes=Buffer.from(text);document.invoice.invoice_pdf_report_file=bytes.toString("base64");
 Object.assign(document.attachment,{file_size:bytes.length,checksum:createHash("sha1").update(bytes).digest("hex")});
}
test("native changes during download cannot release previously read PDF bytes",async t=>{
 for(const [name,mutate] of [
  ["invoice revision",s=>s.document.invoice.write_date="2026-10-08 00:02:00"],
  ["attachment revision",s=>s.document.attachment.write_date="2026-10-08 00:02:00"],
  ["attachment ownership",s=>s.document.attachment.res_id=999],
  ["order linkage",s=>s.f.records["sale.order"][0].invoice_ids=[]],
  ["customer mapping",s=>s.f.transport.customer=async()=>null],
 ])await t.test(name,async t=>{
  const s=await ready(t),{f,order,input}=s,rpc=f.transport.rpc;
  f.transport.rpc=async(model,method,args)=>{const result=await rpc(model,method,args);if(args.fields?.includes("invoice_pdf_report_file"))mutate(s);return result;};
  await assert.rejects(f.service.invoiceDocument(account,order.orderId,input));
 });
});
test("local order version changed during native download rejects the stale document",async t=>{
 const {f,order,input}=await ready(t),original=f.gateway.invoiceDocument;
 const gateway={...f.gateway,invoiceDocument:async(...args)=>{
  const document=await original(...args);f.records["stock.picking"][0].state="done";
  await f.service.refresh(account,order.orderId,{accountScope:order.accountScope,expectedVersion:order.version});return document;
 }};
 await assert.rejects(f.api.createMerchandiseCommerce({db:f.db,gateway}).invoiceDocument(account,order.orderId,input),{code:"ORDER_CHANGED"});
});
test("invoice HTTP returns a private attachment and rejects anonymous, origin, query and account substitutions",async t=>{
 const {f,order,document,input}=await ready(t);let current=account;
 const crypto=await load("lib/server/crypto.ts"),body=await load("lib/server/odoo-bridge-body.ts");
 const requests=await load("lib/server/request.ts",{getD1:()=>f.db,getCustomerContext:()=>({user:current?{accountUserId:current}:null}),...crypto});
 const http=await load("lib/server/merchandise-http.ts",{getD1:()=>f.db,getCustomerContext:()=>({user:current?{accountUserId:current}:null}),...requests,...body,...f.policy,createMerchandiseCommerce:()=>f.service});
 const customerRoutes=await load("lib/server/merchandise-customer-routes.ts",f.policy);
 const route=await load("app/api/account/merchandise/orders/[orderId]/invoice/route.ts",{...http,...customerRoutes}),url="https://fixture.test/api/account/merchandise/orders/"+order.orderId+"/invoice";
 const call=(value=input,origin="https://fixture.test",suffix="",contentType="application/json")=>route.POST(new Request(url+suffix,{method:"POST",headers:{"content-type":contentType,origin},body:typeof value==="string"?value:JSON.stringify(value)}),{params:Promise.resolve({orderId:order.orderId})});
 assert.equal(route.GET,undefined);
 current=null;assert.equal((await call()).status,401);current=account;
 assert.equal((await call(input,"https://foreign.test")).status,403);
 assert.equal((await call(input,"https://fixture.test","?attachmentId=900")).status,400);
 assert.equal((await call("x".repeat(17000))).status,413);assert.equal((await call("{broken")).status,400);
 assert.equal((await call(input,"https://fixture.test","","text/plain")).status,400);
 current=other;const denied=await call();assert.equal(denied.status,409);assert.equal((await denied.json()).code,"ACCOUNT_CHANGED");current=account;
 const response=await call();assert.equal(response.status,200);
 assert.equal(response.headers.get("content-type"),"application/pdf");
 assert.equal(response.headers.get("content-disposition"),'attachment; filename="tngo-test-invoice-1.pdf"');
 assert.equal(response.headers.get("cache-control"),"private, no-store");assert.equal(response.headers.get("x-content-type-options"),"nosniff");
 assert.equal(response.headers.get("content-security-policy"),"default-src 'none'; sandbox");assert.equal(response.headers.get("referrer-policy"),"no-referrer");
 assert.equal(Number(response.headers.get("content-length")),document.bytes.length);assert.deepEqual(Buffer.from(await response.arrayBuffer()),document.bytes);
});

test("the dedicated native invoice supports both Odoo20 Binary values and legacy base64",async t=>{
 const {f,order,document,input}=await ready(t);
 document.invoice.invoice_pdf_report_file.filename="../../ignored-name.pdf";
 assert.deepEqual(Buffer.from((await f.service.invoiceDocument(account,order.orderId,input)).bytes),document.bytes);
 document.invoice.invoice_pdf_report_file=document.invoice.invoice_pdf_report_file.content;
 const legacy=await f.service.invoiceDocument(account,order.orderId,input);
 assert.deepEqual(Buffer.from(legacy.bytes),document.bytes);assert.equal(legacy.filename,"tngo-test-invoice-1.pdf");
});
test("malformed native Binary envelopes fail without changing the receipt",async t=>{
 for(const [name,mutate] of [
  ["missing content",d=>delete d.invoice.invoice_pdf_report_file.content],
  ["mismatched envelope size",d=>d.invoice.invoice_pdf_report_file.size++],
  ["unexpected key",d=>d.invoice.invoice_pdf_report_file.url="https://foreign.fixture.test/"],
  ["non-string filename",d=>d.invoice.invoice_pdf_report_file.filename=77],
 ])await t.test(name,async t=>{
  const {f,order,document,input}=await ready(t);mutate(document);
  await assert.rejects(f.service.invoiceDocument(account,order.orderId,input),{code:"NATIVE_INVOICE_DOCUMENT_INVALID"});
  assert.equal((await f.service.getOrder(account,order.orderId)).version,order.version);
 });
});
