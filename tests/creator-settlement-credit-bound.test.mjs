import test from "node:test";
import assert from "node:assert/strict";
import {nativeInvoiceFixture} from "./support/odoo-native-invoice-fixture.mjs";
for(const count of [21,64])test("native mapping verifies all "+count+" credits without truncation",async t=>{
 const f=await nativeInvoiceFixture(t);for(let i=0;i<count;i++)f.credit(2000+i,0.01);await f.refund(count);
 const result=await f.reader.get(await f.source.get(f.remote.invoice.id));assert.equal(result.refundedMinor,count);assert.equal(result.reconciliation,"matched");
 assert.equal(f.calls.filter(c=>c.model==="account.move"&&c.args.ids[0]!==501).length,count*2);
});
test("native mapping rejects 65, duplicate and foreign credit IDs",async t=>{
 const f=await nativeInvoiceFixture(t),source=await f.source.get(f.remote.invoice.id);
 f.control.mapping.creditNoteIds=Array.from({length:65},(_,i)=>2000+i);await assert.rejects(f.reader.get(source),{code:"NATIVE_INVOICE_MAPPING_INVALID"});assert.equal(f.calls.length,0);
 f.control.mapping.creditNoteIds=[2000,2000];await assert.rejects(f.reader.get(source),{code:"NATIVE_INVOICE_MAPPING_INVALID"});
 f.control.mapping.creditNoteIds=[];f.credit(2000,1);f.native.get("account.move:2000").company_id=[3,"Foreign"];
 await assert.rejects(f.reader.get(source),{code:"NATIVE_INVOICE_SCOPE_CHANGED"});
});
