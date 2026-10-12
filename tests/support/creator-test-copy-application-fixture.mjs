import assert from "node:assert/strict";
import {creatorDocumentFixture} from "./creator-invoice-document-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorTestCopyApplicationFixture(t){
 const f=await creatorDocumentFixture(t,{observe:false}),deps={...f.deps};
 for(const file of ["creator-native-posting","creator-native-subscription-source","creator-native-subscription-reader","creator-native-subscription-mappings","creator-native-subscription-observation","creator-native-subscription-service","creator-test-copy-subscription-reader","creator-test-copy-subscription-service","creator-test-copy-subscription-transport","creator-test-copy-subscription-runtime","creator-test-copy-invoice-reader","creator-test-copy-invoice-transport","creator-test-copy-document-transport","creator-test-copy-document-reader","creator-test-copy-native-ownership","creator-test-copy-native-billing","creator-test-copy-application","creator-test-copy-http"])
  Object.assign(deps,await load("lib/server/"+file+".ts",deps));
 Object.assign(f.mapping,{nativeInvoiceId:10,partnerId:64});
 f.native.delete("account.move:501");f.native.set("account.move:10",f.invoice);Object.assign(f.invoice,{id:10,website_id:false,partner_id:64,ref:"S00026",payment_state:"not_paid",amount_residual:100});
 Object.assign(f.native.get("account.move.line:601"),{move_id:10,partner_id:64,sale_line_ids:[801]});f.attachment.res_id=10;
 const partner=f.native.get("res.partner:401");f.native.delete("res.partner:401");Object.assign(partner,{id:64,company_id:false,active:true});f.native.set("res.partner:64",partner);
 Object.assign(f.native.get("product.product:301"),{company_id:1,product_tmpl_id:2886,active:true,sale_ok:true,type:"service",recurring_invoice:true,taxes_id:[]});Object.assign(f.native.get("res.currency:2"),{active:true});
 f.native.set("sale.order:26",{id:26,company_id:1,website_id:false,partner_id:64,currency_id:2,pricelist_id:5,plan_id:3,is_subscription:true,subscription_state:"3_progress",state:"sale",client_order_ref:"TNGO-QA-T10-20261009-NATIVE-ONLY",order_line:[801],invoice_ids:[10,14],amount_untaxed:100,amount_tax:0,amount_total:100,payment_token_id:false,start_date:"2026-10-08",end_date:"2026-12-07",next_invoice_date:false});
 f.native.set("sale.order.line:801",{id:801,order_id:26,product_id:301,product_uom_qty:1,price_unit:100,price_subtotal:100,price_total:100,tax_ids:[],recurring_invoice:true,subscription_plan_id:3});
 f.native.set("sale.subscription.plan:3",{id:3,active:true,company_id:1,billing_period_value:1,billing_period_unit:"month",billing_first_day:false,auto_close_limit:15,user_closable_options:"end_of_period",invoice_mail_template_id:false});
 f.native.set("product.pricelist:5",{id:5,active:true,company_id:1,currency_id:2});
 const owner={accountUserId:"clerk:user_copyowner",email:"copyowner@fixture.test",provider:"clerk"};
 f.raw.prepare("INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('copy_owner','org_tngo',?,'owner','active')").run(owner.email);
 const source=await deps.createCommittedCreatorRecurringSource({db:f.db}).get(f.created.subscriptionId),recurringMappings=deps.createCreatorRecurringMappings({db:f.db});
 const asOwner=fn=>deps.withCustomerContext({user:owner,clerkSessionPresent:true,canUseOwnerMembership:true},fn);
 await asOwner(()=>recurringMappings.provision({subscriptionId:f.created.subscriptionId,expectedRevision:0,sourceSha256:source.sourceSha256,requestId:"copy-app-mapping-001",reason:"Synthetic reviewed replacement mapping",mapping:{schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",subscriptionId:f.created.subscriptionId,accountUserId:f.user.accountUserId,nativeOrderId:26,partnerId:64,productId:301,currencyId:2,pricelistId:5,planId:3,revision:1}}));
 const uuid=deps.CREATOR_TEST_COPY_UUID,control={nativeDatabaseUuid:uuid,applicationDatabaseUuid:uuid,keys:0,calls:[],onFetch:null};
 const options={db:f.db,origin:"https://qa-app.example.test",invoiceMappings:f.options.mappings,
  assertEnvironment:async db=>{assert.equal(db,f.db);return {nativeDatabaseUuid:control.nativeDatabaseUuid,applicationDatabaseUuid:control.applicationDatabaseUuid};},
  getApiKey:async()=>{control.keys++;return "synthetic_copy_key";},fetch:async(url,init)=>{
   assert.equal(new URL(url).origin,"https://tngo-tv-test-12102026.odoo.com");assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");assert.equal(init.method,"POST");
   const model=new URL(url).pathname.split("/")[3],args=JSON.parse(init.body);control.calls.push({model,args});await control.onFetch?.();
   return Response.json(args.ids.map(id=>f.native.get(model+":"+id)).filter(Boolean).map(row=>Object.fromEntries(args.fields.map(key=>[key,row[key]]))));
  }};
 const make=()=>deps.createCreatorTestCopyApplication(options);
 return {...f,deps,control,options,make,recurringMappings,asOwner};
}
