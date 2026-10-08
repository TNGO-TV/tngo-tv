import assert from "node:assert/strict";
import {AsyncLocalStorage} from "node:async_hooks";
import {studiosFixture,load,insert} from "../helpers/studios-fixture.mjs";
export async function advertisingFixture(t,{reviewed=true}={}){
 const f=await studiosFixture();t?.after?.(f.close);
 const raw=f.raw,owner={accountUserId:"clerk:user_adowner",email:"owner@advertising.test",displayName:"Owner",fullName:null,provider:"clerk"};
 const sponsor={accountUserId:"clerk:user_adsponsor",email:"sponsor@advertising.test",displayName:"Sponsor",fullName:null,provider:"clerk"};
 const other={...sponsor,accountUserId:"clerk:user_otherad",email:"other@advertising.test"};
 insert(raw,"organization_memberships",{id:"advertising_owner",organization_id:"org_tngo",user_email:owner.email,role:"owner",status:"active"});
 const channelId="advertising_sponsor_channel";
 insert(raw,"channels",{id:channelId,organization_id:"org_tngo",slug:"advertising-sponsor",name:"Approved sponsor",channel_type:"manufacturer",verification_status:"verified",publishing_status:"active"});
 insert(raw,"channel_studio_workspaces",{channel_id:channelId,organization_id:"org_tngo",status:"active",template_key:"standard_channel_v1",template_version:1,terms_version:"fixture",created_by:owner.email,updated_by:owner.email});
 insert(raw,"channel_invitations",{id:"advertising_invitation",organization_id:"org_tngo",channel_id:channelId,invited_email:sponsor.email,role:"brand_admin",token_sha256:"d".repeat(64),status:"accepted",accepted_by:sponsor.email,accepted_at:new Date().toISOString()});
 insert(raw,"channel_memberships",{id:"advertising_member",organization_id:"org_tngo",channel_id:channelId,user_email:sponsor.email,account_user_id:sponsor.accountUserId,role:"brand_admin",status:"active",invitation_id:"advertising_invitation",activated_by:owner.email,activated_at:new Date().toISOString()});
 const control={beforeBatch:null,skipAt:-1,failAt:-1,commitThenThrow:false,onRead:null,mapping:null,unavailable:false};
 let tail=Promise.resolve();
 const db={prepare:f.db.prepare,withSession:()=>db,batch(statements){
  const task=tail.then(async()=>{const hook=control.beforeBatch;control.beforeBatch=null;if(hook)await hook();
   raw.exec("BEGIN IMMEDIATE");try{const results=[];for(let i=0;i<statements.length;i++){
    if(control.failAt===i)throw Error("Synthetic storage failure");
    results.push(control.skipAt===i?{meta:{changes:0}}:await statements[i].run());
   }raw.exec("COMMIT");if(control.commitThenThrow){control.commitThenThrow=false;throw Error("Synthetic lost acknowledgement");}return results;
   }catch(e){if(raw.isTransaction)raw.exec("ROLLBACK");throw e;}
  });tail=task.catch(()=>{});return task;
 }};
 const deps={...await load("lib/server/crypto.ts"),...await load("lib/domain/partner-messages.ts"),...await load("lib/server/partner-messages.ts"),AsyncLocalStorage,getD1:()=>db};
 for(const file of ["lib/domain/commerce-policy.ts","lib/domain/advertising-accounting.ts","lib/server/customer-context.ts","lib/server/request.ts","lib/server/studio.ts","lib/server/odoo-bridge-body.ts",
  "lib/domain/booking-payment-bridge.ts","lib/domain/advertising-accounting-bridge.ts","lib/server/advertising-accounting-requests.ts","lib/server/odoo-advertising-reader.ts","lib/server/odoo-advertising-transport.ts","lib/server/advertising-accounting.ts","lib/server/advertising-accounting-http.ts"])
  Object.assign(deps,await load(file,file==="lib/server/odoo-advertising-reader.ts"?{...deps,positive:deps.advertisingPositive,money:deps.advertisingMinor}:deps));
 const as=(user,fn)=>deps.withCustomerContext({user,clerkSessionPresent:true,canUseOwnerMembership:user?.accountUserId===owner.accountUserId},fn);
 const asOwner=fn=>as(owner,fn);
 const messageId="partner_house_origin_v11",messageVersion=1;
 const initial=raw.prepare("SELECT * FROM partner_messages WHERE id=?").get(messageId);
 const message=await db.prepare(deps.ownerPartnerMessageSelect+" WHERE pm.id=?").bind(messageId).first();
 const contentJson=JSON.stringify(deps.validatePartnerMessageInput(message).value),contentSha256=await deps.sha256Hex(contentJson);
 if(reviewed)insert(raw,"audit_events",{id:"advertising_initial_review",organization_id:"org_tngo",actor_email:owner.email,action:"partner_message.activated",entity_type:"partner_message",entity_id:messageId,payload_json:JSON.stringify({publicationReview:{version:1,contentSha256,rightsConfirmed:true,disclosureConfirmed:true}})});
 if(reviewed)insert(raw,"outbox_events",{id:"advertising_initial_release",organization_id:"org_tngo",topic:"homepage.partner_message.changed",aggregate_type:"partner_message",aggregate_id:messageId,payload_json:JSON.stringify({messageId,version:1,status:"active"})});
 const source={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",messageId,messageVersion,contentJson,contentSha256,
  sponsorAccountUserId:sponsor.accountUserId,sponsorChannelId:channelId,
  reference:"tngo:advertising:test:"+await deps.sha256Hex(JSON.stringify([messageId,messageVersion,contentSha256,sponsor.accountUserId,channelId]))};
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",accountUserId:sponsor.accountUserId,channelId,partnerId:401,productId:301,currencyId:2,currency:"USD",stripeCustomerId:"cus_advertising",revision:1};control.mapping=mapping;
 const at=new Date(Date.now()-60000).toISOString().slice(0,19).replace("T"," ");
 const native=new Map([
  ["website:1",{id:1,company_id:[1,"TNGo"]}],["res.partner:401",{id:401,company_id:false,active:true}],["product.product:301",{id:301,company_id:[1,"TNGo"]}],
  ["res.currency:2",{id:2,name:"USD",rounding:0.01,decimal_places:2}],
  ["sale.order:101",{id:101,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:[401,"Sponsor"],currency_id:[2,"USD"],client_order_ref:source.reference,state:"sale",order_line:[201],invoice_ids:[501],amount_total:"123.45",amount_tax:"3.45",write_date:at}],
  ["sale.order.line:201",{id:201,order_id:[101,"Order"],company_id:[1,"TNGo"],product_id:[301,"Placement"],product_uom_qty:1,price_total:"123.45",price_subtotal:"120",display_type:false}],
  ["account.move:501",{id:501,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:[401,"Sponsor"],currency_id:[2,"USD"],move_type:"out_invoice",state:"posted",payment_state:"paid",amount_total:"123.45",amount_tax:"3.45",amount_residual:0,reversed_entry_id:false,invoice_line_ids:[601],write_date:at}],
  ["account.move.line:601",{id:601,move_id:[501,"Invoice"],company_id:[1,"TNGo"],partner_id:[401,"Sponsor"],currency_id:[2,"USD"],product_id:[301,"Placement"],quantity:1,price_total:"123.45",price_subtotal:"120",display_type:"product",sale_line_ids:[201]}],
  ["payment.transaction:701",{id:701,company_id:[1,"TNGo"],partner_id:[401,"Sponsor"],currency_id:[2,"USD"],sale_order_ids:[101],state:"done",amount:"123.45",provider_id:[801,"Stripe test"],provider_reference:"pi_advertising",reference:"TNGO-AD-FIXTURE",operation:"online_redirect",source_transaction_id:false,write_date:at}],
  ["payment.provider:801",{id:801,company_id:[1,"TNGo"],active:true,code:"stripe"}],
 ]);
 const intent={id:"pi_advertising",object:"payment_intent",livemode:false,customer:mapping.stripeCustomerId,currency:"usd",amount:12345,amount_received:12345,status:"succeeded",latest_charge:"ch_advertising",description:"TNGO-AD-FIXTURE",client_secret:"MUST_NOT_LEAK"};
 const charge={id:"ch_advertising",object:"charge",livemode:false,customer:mapping.stripeCustomerId,payment_intent:intent.id,currency:"usd",amount:12345,paid:true,captured:true,status:"succeeded",amount_refunded:0,disputed:false};
 const stripe=new Map([["/v1/payment_intents/"+intent.id,intent],["/v1/charges/"+charge.id,charge]]),calls=[];
 const relation=v=>Array.isArray(v)&&v.length===2&&typeof v[1]==="string"?v[0]:v;
 const nativeFetch=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,"https://tngo-tv.odoo.com");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.equal(init.headers.authorization,"Bearer fixture_odoo_key");
  const args=JSON.parse(init.body),model=u.pathname.split("/")[3],method=u.pathname.split("/")[4];
  const request={model,method,args};calls.push(request);control.onRead?.(request);
  if(control.unavailable)throw Error("Synthetic native outage");
  let rows=[...native].filter(([key])=>key.startsWith(model+":")).map(([,v])=>v);
  if(method==="read")rows=rows.filter(v=>args.ids.includes(v.id));
  else {assert.equal(args.limit,101);assert.equal(args.order,"id asc");rows=rows.filter(v=>args.domain.every(([field,op,value])=>op==="="?relation(v[field])===value:op==="in"&&Array.isArray(v[field])&&v[field].some(id=>value.includes(id)))).sort((a,b)=>a.id-b.id).slice(0,args.limit);}
  return Response.json(rows.map(v=>Object.fromEntries(args.fields.map(k=>[k,structuredClone(v[k])]))));
 };
 const read=deps.createOdooAdvertisingTransport({getApiKey:async()=>"fixture_odoo_key",fetch:nativeFetch});
 const reader=deps.createOdooAdvertisingReader({read,sponsorMappings:{get:async()=>control.mapping},stripeRead:async path=>{assert.ok(stripe.has(path));return structuredClone(stripe.get(path));}});
 const service=deps.createAdvertisingAccountingService({db,nativeReader:reader}),http=deps.createAdvertisingAccountingHttp({db,nativeReader:reader});
 const input={messageId,messageVersion,contentSha256,sponsorAccountUserId:sponsor.accountUserId,sponsorChannelId:channelId,nativeOrderId:101};
 const link=()=>asOwner(()=>service.link(owner,input));
 const state=()=>asOwner(()=>service.ownerDashboard(owner));
 const reconcile=id=>asOwner(()=>service.reconcile(owner,id));
 function refund(minor,id=502){
  const text=(minor/100).toFixed(2);
  native.set("account.move:"+id,{...native.get("account.move:501"),id,move_type:"out_refund",amount_total:text,amount_tax:0,reversed_entry_id:[501,"Invoice"],invoice_line_ids:[]});
  native.set("payment.transaction:"+(id+300),{...native.get("payment.transaction:701"),id:id+300,amount:"-"+text,operation:"refund",source_transaction_id:[701,"Payment"],provider_reference:"re_fixture"+id});
  stripe.set("/v1/refunds/re_fixture"+id,{id:"re_fixture"+id,object:"refund",payment_intent:intent.id,charge:charge.id,currency:charge.currency,amount:minor,status:"succeeded"});
  charge.amount_refunded+=minor;
 }
 const counts=()=>({contracts:raw.prepare("SELECT count(*) n FROM advertising_accounting_contracts").get().n,observations:raw.prepare("SELECT count(*) n FROM advertising_accounting_observations").get().n,audits:raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='advertising_contract'").get().n,outbox:raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic=?").get(deps.ADVERTISING_ACCOUNTING_TOPIC).n});
 return {...f,db,deps,control,owner,sponsor,other,channelId,as,asOwner,source,mapping,native,intent,charge,stripe,reader,service,http,input,link,state,reconcile,refund,counts,calls,initial,nativeFetch};
}
