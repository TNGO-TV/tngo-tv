import assert from "node:assert/strict";
import test from "node:test";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const {creatorDocumentFixture}=await import(pathToFileURL(resolve(process.cwd(),"tests/support/creator-invoice-document-fixture.mjs")));
test("REPRO: native20 Binary.read report shape rejects before compatibility correction",async t=>{
 const f=await creatorDocumentFixture(t);
 f.invoice.invoice_pdf_report_file={content:f.bytes.toString("base64"),size:f.bytes.length,filename:"invoice.pdf"};
 await assert.rejects(f.download(),/CREATOR_DOCUMENT_INVALID/);
});
