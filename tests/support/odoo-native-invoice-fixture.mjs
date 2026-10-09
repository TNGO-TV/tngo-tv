import assert from "node:assert/strict";
import {creatorSubscriptionFixture} from "./creator-subscription-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function nativeInvoiceFixture(t){
 const f=await creatorSubscriptionFixture(t);
 const created=await f.body(await f.start()),remote=f.complete(created.subscriptionId);
 await f.body(await f.notify("invoice.paid",remote.invoice));
 const deps={...f.deps};
 for(const file of ["lib/server/odoo-creator-invoice-source.ts","lib/server/odoo-native-invoice-reader.ts","lib/server/odoo-native-invoices.ts","lib/server/creator-invoice-history-http.ts"])
  Object.assign(deps,await load(file,deps));
 const source=deps.createCommittedCreatorInvoiceSource({db:f.db});
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",currency:"USD",
  invoiceId:remote.invoice.id,accountUserId:f.user.accountUserId,subscriptionId:created.subscriptionId,
  nativeInvoiceId:501,partnerId:401,productId:301,currencyId:2,revision:1,creditNoteIds:[]};
 const at=new Date(Date.now()-60000).toISOString().slice(0,19).replace("T"," ");
 const reference=await deps.nativeCreatorInvoiceReference(remote.invoice.id);
 const native=new Map([
 ["website:1",{id:1,company_id:[1,"TNGo"]}],["res.partner:401",{id:401,company_id:false}],
 ["product.product:301",{id:301,company_id:[1,"TNGo"]}],["res.currency:2",{id:2,name:"USD",rounding:0.01,decimal_places:2}],
 ["account.move:501",{id:501,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:[401,"Customer"],currency_id:[2,"USD"],
  move_type:"out_invoice",state:"posted",payment_state:"paid",name:"TEST/2026/001",ref:reference,invoice_line_ids:[601],
  amount_total:100,amount_residual:0,amount_tax:0,write_date:at,reversed_entry_id:false}],
 ["account.move.line:601",{id:601,move_id:[501,"Invoice"],company_id:[1,"TNGo"],partner_id:[401,"Customer"],currency_id:[2,"USD"],
  product_id:[301,"Creator"],quantity:1,price_unit:100,price_subtotal:100,price_total:100,display_type:"product",tax_ids:[],write_date:at}],
 ]);
 const calls=[],control=Object.assign(f.control,{mapping,onRead:null,unavailable:false});
 const options={read:async request=>{
  calls.push(request);control.onRead?.(request);assert.equal(request.method,"read");
  assert.deepEqual(request.args.context,{allowed_company_ids:[1],website_id:1,active_test:false});
  if(control.unavailable)throw Error("Synthetic native outage");
  return request.args.ids.map(id=>structuredClone(native.get(request.model+":"+id))).filter(Boolean);
 },mappings:{get:async()=>control.mapping}};
 const reader=deps.createNativeCreatorInvoiceReader(options);
 const observe=()=>deps.observeNativeCreatorInvoice(f.db,reader,remote.invoice.id);
 const history=()=>f.asUser(()=>deps.getCustomerNativeInvoiceHistory(f.db,f.user.accountUserId));
 function credit(id,amount){
  const lineId=id+100;
  const invoice={...native.get("account.move:501"),id,move_type:"out_refund",name:"TEST/REF/"+id,
   invoice_line_ids:[lineId],reversed_entry_id:[501,"Invoice"],amount_total:amount,
   write_date:new Date(Date.parse(at.replace(" ","T")+"Z")+1000).toISOString().slice(0,19).replace("T"," ")};
  const line={...native.get("account.move.line:601"),id:lineId,move_id:[id,"Credit"],
   price_unit:amount,price_subtotal:amount,price_total:amount};
  native.set("account.move:"+id,invoice);native.set("account.move.line:"+lineId,line);
  control.mapping.creditNoteIds.push(id);control.mapping.revision++;
 }
 async function refund(amount){
  remote.charge.amount_refunded=amount;
  await f.body(await f.notify("charge.refunded",remote.charge));
 }
 return {...f,created,remote,deps,source,reader,mapping,native,calls,control,options,observe,history,credit,refund};
}
