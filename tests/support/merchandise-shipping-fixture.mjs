import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {merchandiseFixture,account,stamp} from "./merchandise-fixture.mjs";
const sha=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function shippingFixture(t,{configured=true}={}){
 const f=await merchandiseFixture(t),{records,transport,control,calls,gateway}=f;
 Object.assign(records,{
  "res.partner":[{id:102,company_id:1,parent_id:101,active:true,name:"Fixture recipient",street:"12 Test Way",street2:false,city:"Test City",zip:"10001",country_id:1,state_id:9,write_date:"2026-10-08 00:00:00"}],
  "res.country":[{id:1,name:"United States"}],
  "delivery.carrier":[{id:88,company_id:1,website_id:1,website_published:true,active:true,name:"Fixture ground delivery",product_id:99,write_date:"2026-10-08 00:00:00"}],
  "choose.delivery.carrier":[],
 });
 Object.assign(control,{rate:5,guardCalls:0,wizardCreates:0,updates:0,lostWizardCreate:false,lostConfirm:false,beforeGuard:null,guardRequests:[]});
 const base=transport.rpc;
 const date=()=>new Date(Date.parse(stamp)+control.updates*1000).toISOString().replace("T"," ").replace(".000Z","");
 const revision=value=>new Date(value.replace(" ","T")+"Z").toISOString();
 const context={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
 const match=(row,domain)=>domain.every(([key,op,value])=>op==="="?row[key]===value:op==="in"&&value.includes(row[key]));
 transport.rpc=async(model,method,args)=>{
  if(model==="sale.order"&&method==="create"){
   try{return await base(model,method,args);}
   finally{
    const order=records[model][0];
    if(order&&!order.shippingFixture){
     order.shippingFixture=true;order.tngo_merchandise_test_order=Boolean(args.vals_list[0].tngo_merchandise_test_order);
     order.carrier_id=false;order.tngo_delivery_confirmation=false;order.order_line=[201];
     order.amount_untaxed=50;order.amount_tax=4;order.amount_total=54;
     records["sale.order.line"]=records["sale.order.line"].filter(row=>!row.is_delivery);
    }
   }
  }
  if(!["res.partner","res.country","delivery.carrier","choose.delivery.carrier"].includes(model))return base(model,method,args);
  calls.push({model,method,args:structuredClone(args)});assert.deepEqual(args.context,context);
  if(method==="create"){
   assert.equal(model,"choose.delivery.carrier");assert.deepEqual(Object.keys(args.vals_list[0]).sort(),["carrier_id","order_id"]);
   control.wizardCreates++;
   const v=args.vals_list[0],wizardId=899+control.wizardCreates;
   records[model].push({id:wizardId,order_id:v.order_id,partner_id:101,carrier_id:v.carrier_id,available_carrier_ids:[88],company_id:1,currency_id:2,delivery_price:0,display_price:0,write_date:date()});
   if(control.lostWizardCreate){control.lostWizardCreate=false;throw Error("lost wizard create acknowledgement");}
   return [wizardId];
  }
  if(method==="update_price"){
   control.updates++;const row=records[model].find(item=>args.ids.includes(item.id));assert.ok(row);
   row.delivery_price=control.rate;row.display_price=control.rate;row.write_date=date();return {type:"ir.actions.act_window",res_id:row.id};
  }
  if(method==="tngo_confirm_delivery"){
   control.guardCalls++;control.guardRequests.push(structuredClone(args.expected));
   const e=args.expected,o=records["sale.order"][0],w=records[model].find(row=>row.id===e.wizardId);
   assert.deepEqual(args.ids,[e.wizardId]);assert.equal(e.mode,"test");assert.equal(e.companyId,1);assert.equal(e.websiteId,1);
   if(control.beforeGuard)await control.beforeGuard();
   const snapshot=structuredClone(records);
   try{
    const draft=await gateway.quote(account,o.client_order_ref,[{...f.source,quantity:2}],false,true,e.previousConfirmation);
    if(!o.tngo_merchandise_test_order||!("stage" in draft)||e.nativeOrderId!==o.id||e.partnerId!==o.partner_id||e.shippingPartnerId!==o.partner_shipping_id||e.carrierId!==w.carrier_id||draft.orderFingerprint!==e.orderFingerprint||draft.addressFingerprint!==e.addressFingerprint||revision(w.write_date)!==e.wizardRevision||e.orderRevision!==draft.revision||e.addressRevision!==draft.addressRevision)throw new f.policy.CommerceError("NATIVE_DELIVERY_ORDER_CHANGED",409);
    if(Math.round(control.rate*100)!==e.deliveryPriceMinor)throw new f.policy.CommerceError("NATIVE_DELIVERY_RATE_CHANGED",409);
    const price=control.rate,tax=Math.round(price*8)/100;
    records["sale.order.line"]=records["sale.order.line"].filter(row=>!row.is_delivery);
    records["sale.order.line"].push({id:202,order_id:200,product_id:99,product_uom_qty:1,price_unit:price,price_subtotal:price,price_tax:tax,price_total:price+tax,is_delivery:true});
    Object.assign(o,{carrier_id:e.carrierId,order_line:[201,202],amount_untaxed:50+price,amount_tax:4+tax,amount_total:54+price+tax,write_date:"2026-10-08 00:03:00"});
    const old=o.tngo_delivery_confirmation;
    const history=old?[...(old.history??[]),Object.fromEntries(Object.entries(old).filter(([key])=>key!=="history"))]:[];
    o.tngo_delivery_confirmation={operationKey:e.operationKey,requestSha256:sha(Object.fromEntries(Object.entries(e).sort(([a],[b])=>a.localeCompare(b)))),result:{operationKey:e.operationKey,nativeOrderId:o.id,applied:true,mode:"test"},...(history.length?{history}:{})};
   }catch(error){for(const key of Object.keys(records))records[key]=snapshot[key];if(error instanceof f.policy.CommerceError)return {operationKey:e.operationKey,nativeOrderId:e.nativeOrderId,applied:false,mode:"test",code:error.code};throw error;}
   if(control.lostConfirm){control.lostConfirm=false;throw Error("lost atomic native confirmation acknowledgement");}
   return {operationKey:e.operationKey,nativeOrderId:e.nativeOrderId,applied:true,mode:"test"};
  }
  let selected=method==="read"?records[model].filter(row=>args.ids.includes(row.id)):records[model].filter(row=>match(row,args.domain));
  if(method==="search_read"){assert.equal(args.order,"id asc");selected=selected.toSorted((a,b)=>a.id-b.id).slice(0,args.limit);}
  return selected.map(row=>Object.fromEntries(["id",...args.fields].filter(key=>key in row).map(key=>[key,structuredClone(row[key])])));
 };
 if(configured)transport.confirmTestDelivery=f.native.guardedMerchandiseDeliveryBridge(transport.rpc);
 function body(order,extra={}){return {accountScope:order.accountScope,expectedVersion:order.version,expectedShippingVersion:order.delivery.version,...extra};}
 async function start(){await f.save();return f.prepare();}
 async function options(order){return f.service.delivery(account,order.orderId,body(order),"options");}
 async function rate(order){const result=await options(order);return f.service.delivery(account,order.orderId,body(result.order,{carrierKey:result.choices[0].key}),"rate");}
 async function confirm(order){return f.service.delivery(account,order.orderId,body(order),"confirm");}
 return {...f,body,start,options,rate,confirm};
}
