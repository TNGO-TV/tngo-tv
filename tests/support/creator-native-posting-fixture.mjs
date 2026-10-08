import assert from "node:assert/strict";
import {nativeInvoiceFixture} from "./odoo-native-invoice-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorPostingFixture(t){
 const f=await nativeInvoiceFixture(t),deps={...f.deps};
 for(const file of ["lib/server/creator-native-posting.ts","lib/domain/creator-posting-bridge.ts","lib/server/creator-native-posting-transport.ts"])Object.assign(deps,await load(file,deps));
 const config={schemaVersion:1,revision:1,enabled:true,mode:"test",companyId:1,websiteId:1,currencyId:2,productId:301,
  journalId:201,incomeAccountId:101,receivableAccountId:102,taxIds:[]};
 const customer={name:"Synthetic Creator",email:"creator@example.invalid",expectedPartnerId:null};
 const rows={"account.move":[],"account.move.line":[],"res.partner":[]},calls=[];
 const control={config,customer,lostPost:false,onCall:null,posts:0};
 const fetch=async(url,init)=>{
  const path=new URL(url).pathname,args=JSON.parse(init.body);assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");
  assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.deepEqual(args.context.allowed_company_ids,[1]);assert.equal(args.context.website_id,1);
  calls.push({path,args:structuredClone(args)});await control.onCall?.(path,args);
  if(path==="/json/2/ir.actions.server/run"){
   control.posts++;assert.deepEqual(args.ids,[424]);assert.equal(args.context.active_model,"res.company");
   const request=args.context.tngo_creator_invoice;
   const result={schemaVersion:1,mode:"test",invoiceId:request.source.invoiceId,accountUserId:request.source.accountUserId,
    nativeInvoiceId:701,partnerId:401,productId:301,currencyId:2,requestSha256:request.requestSha256,posted:true};
   rows["account.move"]=[{id:701,company_id:1,website_id:1,partner_id:401,currency_id:2,move_type:"out_invoice",
    state:"posted",ref:request.reference,journal_id:201,reversed_entry_id:false,amount_total:100,amount_tax:0,invoice_line_ids:[702],line_ids:[702,703],
    x_tngo_creator_invoice_id:request.source.invoiceId,x_tngo_creator_posting_receipt:{request,result}}];
   rows["account.move.line"]=[{id:702,company_id:1,move_id:701,partner_id:401,currency_id:2,product_id:301,
    account_id:101,quantity:1,price_unit:100,price_subtotal:100,price_total:100,tax_ids:[],display_type:"product",balance:-100,amount_currency:-100},
    {id:703,company_id:1,move_id:701,partner_id:401,currency_id:2,account_id:102,display_type:"payment_term",balance:100,amount_currency:100}];
   rows["res.partner"]=[{id:401,company_id:1,active:true,x_tngo_creator_account:request.source.accountUserId}];
   if(control.lostPost){control.lostPost=false;throw Error("Synthetic lost native response");}
   return Response.json(result);
  }
  const [,,,model,method]=path.split("/");
  assert.ok(rows[model],"Unapproved model "+model);
  let selected=rows[model];
  if(method==="read")selected=selected.filter(row=>args.ids.includes(row.id));
  else{assert.equal(method,"search_read");assert.equal(args.limit,2);assert.equal(args.order,"id asc");
   selected=selected.filter(row=>args.domain.every(([field,op,value])=>op==="="&&row[field]===value)).slice(0,2);}
  return Response.json(selected.map(row=>Object.fromEntries(args.fields.map(key=>[key,row[key]]))));
 };
 const transport=deps.createCreatorNativePostingTransport({getApiKey:async()=>"synthetic_creator_key",actionId:424,fetch});
 const options={db:f.db,customer:async()=>control.customer,configuration:async()=>control.config,transport};
 const service=deps.createCreatorNativePostingService(options),mappings=deps.createPostedCreatorInvoiceMappings(f.db);
 return {...f,databaseControl:f.control,deps,rows,calls,control,config,customer,options,transport,service,mappings,invoiceId:f.remote.invoice.id,nativeFetch:fetch};
}
