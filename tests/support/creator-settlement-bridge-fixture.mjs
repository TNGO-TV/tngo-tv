import assert from "node:assert/strict";
import fs from "node:fs";
import {creatorBridgeFixture} from "./creator-posting-bridge-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
/** Synthetic JSON2 only. Actual isolated Odoo evidence is a separate acceptance run. */
export async function creatorSettlementBridgeFixture(t){
 const f=await creatorBridgeFixture(t);await f.bridge.run(f.invoiceId);
 const deps={...f.deps};
 for(const file of ["lib/domain/creator-settlement-bridge.ts","lib/server/creator-native-settlement-transport.ts","lib/server/creator-settlement-bridge.ts","lib/server/creator-settlement-bridge-client.ts","lib/server/creator-settlement-vps-bridge.ts"])Object.assign(deps,await load(file,deps));
 const posting=await f.client.read(f.invoiceId),config={schemaVersion:1,revision:1,enabled:true,mode:"test",companyId:1,websiteId:1,journalId:801,inboundMethodId:802,outboundMethodId:803,bankAccountId:804};
 const descriptor={schemaVersion:1,actionId:425,actionCodeSha256:deps.CREATOR_SETTLEMENT_ACTION_SHA256,config};
 const code=fs.readFileSync("integrations/odoo/online/tngo_creator_settlement_online/actions/settle_invoice.xml","utf8").split("<![CDATA[")[1].split("]]>")[0].trim();
 const metadata=f.metadata,rows=f.rows;
 metadata["ir.model.data"].push({id:904,module:"tngo_creator_settlement_online",name:"settle_test_creator_invoice",model:"ir.actions.server",res_id:425});
 metadata["ir.actions.server"].push({id:425,model_id:20,group_ids:[4],state:"code",code});
 metadata["res.company"][0].x_tngo_creator_settlement_config=config;
 Object.assign(rows,{
  "account.journal":[{id:801,active:true,company_id:1,type:"bank",currency_id:2,default_account_id:804}],
  "account.account":[{id:804,active:true,company_ids:[1],currency_id:2,account_type:"asset_cash"}],
  "account.payment.method.line":[{id:802,journal_id:801,code:"manual",payment_type:"inbound",payment_account_id:804},{id:803,journal_id:801,code:"manual",payment_type:"outbound",payment_account_id:804}],
  "account.payment.method":[{id:805,code:"manual"}],"account.payment":[],
 });
 const invoice=rows["account.move"][0];Object.assign(invoice,{amount_residual:100,payment_state:"not_paid",reversal_move_ids:[],reconciled_payment_ids:[],matched_payment_ids:[],x_tngo_creator_settlement_receipt:false});
 const control={descriptor,posts:0,lostPost:false,loseConfirm:false,onNative:null,onWorker:null},requests=[],nativeCalls=[];
 let next=1000;
 function payment(target,amount,refund,memo){
  const id=next++,move=next++,cash=next++,term=next++,sign=refund?-1:1;
  rows["account.payment"].push({id,company_id:1,partner_id:401,currency_id:2,journal_id:801,payment_method_line_id:refund?803:802,payment_method_id:805,outstanding_account_id:804,destination_account_id:102,payment_type:refund?"outbound":"inbound",partner_type:"customer",memo,amount:amount/100,state:"paid",move_id:move,is_reconciled:true,is_matched:true,reconciled_invoice_ids:[target.id],reconciled_bill_ids:[]});
  rows["account.move"].push({id:move,state:"posted",company_id:1,line_ids:[cash,term]});
  const line={company_id:1,move_id:move,partner_id:401,currency_id:2};
  rows["account.move.line"].push({...line,id:cash,account_id:804,balance:sign*amount/100,amount_currency:sign*amount/100},{...line,id:term,account_id:102,balance:-sign*amount/100,amount_currency:-sign*amount/100,reconciled:true});
  Object.assign(target,{amount_residual:0,payment_state:"paid",reconciled_payment_ids:[id],matched_payment_ids:[id]});
  rows["account.move.line"].find(l=>l.id===target.line_ids[1]).reconciled=true;
  return id;
 }
 function settle(r){
  const old=invoice.x_tngo_creator_settlement_receipt;if(old&&old.requestSha256===r.requestSha256)return old.result;
  const paymentId=old?old.paymentId:payment(invoice,10000,false,posting.request.reference+":payment"),credits=old?structuredClone(old.credits):[];
  const delta=r.source.refundedMinor-(old?old.refundedMinor:0);assert.ok(delta>=0);assert.ok(!delta||credits.length<64);
  if(delta){
   const id=next++,product=next++,term=next++;
   const credit={...invoice,id,move_type:"out_refund",amount_total:delta/100,reversed_entry_id:invoice.id,invoice_line_ids:[product],line_ids:[product,term],reversal_move_ids:[],x_tngo_creator_invoice_id:false,x_tngo_creator_posting_receipt:false,x_tngo_creator_settlement_receipt:false};
   rows["account.move"].push(credit);
   const line={company_id:1,move_id:id,partner_id:401,currency_id:2};
   rows["account.move.line"].push({...line,id:product,account_id:101,display_type:"product",product_id:301,quantity:1,price_unit:delta/100,price_subtotal:delta/100,price_total:delta/100,tax_ids:[],balance:delta/100,amount_currency:delta/100},{...line,id:term,account_id:102,display_type:"payment_term",balance:-delta/100,amount_currency:-delta/100,reconciled:true});
   const pid=payment(credit,delta,true,posting.request.reference+":refund:"+r.source.refundedMinor);
   credits.push({invoiceId:id,paymentId:pid,amountMinor:delta,sourceSha256:r.source.sourceSha256,requestSha256:r.requestSha256});invoice.reversal_move_ids.push(id);
  }
  const result={schemaVersion:1,mode:"test",invoiceId:r.source.invoiceId,accountUserId:r.source.accountUserId,nativeInvoiceId:invoice.id,requestSha256:r.requestSha256,sourceSha256:r.source.sourceSha256,paymentId,creditNoteIds:credits.map(c=>c.invoiceId),refundPaymentIds:credits.map(c=>c.paymentId),paidMinor:10000,refundedMinor:r.source.refundedMinor};
  invoice.x_tngo_creator_settlement_receipt={schemaVersion:1,postingRequestSha256:r.postingRequestSha256,config:r.config,paymentId,credits,refundedMinor:r.source.refundedMinor,sourceVersion:r.source.sourceVersion,sourceSha256:r.source.sourceSha256,requestSha256:r.requestSha256,result};return result;
 }
 const nativeFetch=async(url,init)=>{
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  const path=new URL(url).pathname,args=JSON.parse(init.body);nativeCalls.push({path,args:structuredClone(args)});await control.onNative?.(path,args);
  if(path==="/json/2/ir.actions.server/run"){
   assert.deepEqual(args.ids,[425]);assert.deepEqual(args.context.allowed_company_ids,[1]);assert.equal(args.context.website_id,1);
   control.posts++;const result=settle(args.context.tngo_creator_settlement);
   if(control.lostPost){control.lostPost=false;throw Error("lost native reply");}return Response.json(result);
  }
  const [,,,model,method]=path.split("/");assert.ok(metadata[model]||rows[model],"Unexpected model "+model);
  let selected=metadata[model]??rows[model];
  if(method==="read")selected=selected.filter(row=>args.ids.includes(row.id));
  else{assert.equal(method,"search_read");selected=selected.filter(row=>args.domain.every(([field,op,value])=>op==="="&&row[field]===value)).slice(0,2);}
  return Response.json(selected.map(row=>Object.fromEntries(args.fields.map(key=>[key,structuredClone(row[key]??false)]))));
 };
 const worker=deps.createCreatorSettlementBridgeService({db:f.db});
 const client=deps.createCreatorSettlementBridgeClient({origin:"https://tngo.tv",token:"c".repeat(64),fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/creator-settlements");assert.equal(init.headers.authorization,"Bearer "+"c".repeat(64));
  const body=JSON.parse(init.body);requests.push(structuredClone(body));await control.onWorker?.(body);
  try{const result=await worker.handle(body);if(body.operation==="confirm"&&control.loseConfirm){control.loseConfirm=false;throw Error("lost acknowledgement");}return Response.json(result);}
  catch(e){if(e.message==="lost acknowledgement")throw e;return Response.json({code:e.code},{status:e.status??409});}
 }});
 let state=null;const journal={transaction:async fn=>fn({read:async()=>structuredClone(state),write:async v=>{state=structuredClone(v);}})};
 const bridgeOptions={origin:"https://tngo.tv",client,descriptor:async()=>control.descriptor,journal,getApiKey:async()=>"synthetic_settlement_key",nativeFetch};
 return {...f,deps,posting,descriptor,config,metadata,rows,invoice,control,requests,nativeCalls,worker,client,bridgeOptions,bridge:deps.createCreatorSettlementVpsBridge(bridgeOptions),nativeFetch,journalState:()=>structuredClone(state),setJournal:v=>{state=structuredClone(v);}};
}
