import assert from "node:assert/strict";
import {instructorBookingFixture} from "./instructor-booking-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function bookingPaymentFixture(t){
 const f=await instructorBookingFixture(t),native=f.native;
 const at=native.get("calendar.event:51").write_date,partner=[41,"Booker"];
 Object.assign(native.get("appointment.type:31"),{has_payment_step:true,product_id:[301,"Lesson"],product_currency_id:[2,"USD"]});
 Object.assign(native.get("calendar.event:51"),{sale_order_line_ids:[201]});
 const {id:bookingId}=await f.observe();
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,mode:"test",bookingId,nativeEventId:51,nativeBookingId:71,
  accountUserId:f.customer.accountUserId,instructorChannelId:f.channelId,productId:301,currencyId:2,currency:"USD",stripeCustomerId:"cus_booking",revision:1};
 for(const [key,value] of [
  ["calendar.booking:71",{id:71,appointment_type_id:[31,"Type"],partner_id:partner,product_id:[301,"Lesson"],calendar_event_id:[51,"Event"],account_move_id:[501,"Invoice"],order_line_id:[201,"Line"],
   start:native.get("calendar.event:51").start,stop:native.get("calendar.event:51").stop,write_date:at}],
  ["product.product:301",{id:301,company_id:[1,"TNGo"]}],
  ["res.currency:2",{id:2,name:"USD",rounding:0.01,decimal_places:2}],
  ["sale.order:101",{id:101,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:partner,currency_id:[2,"USD"],client_order_ref:"Native appointment order",state:"sale",order_line:[201],invoice_ids:[501],amount_total:"123.45",amount_tax:"3.45",write_date:at}],
  ["sale.order.line:201",{id:201,calendar_event_id:[51,"Event"],calendar_booking_ids:[71],order_id:[101,"Order"],company_id:[1,"TNGo"],product_id:[301,"Lesson"],product_uom_qty:1,price_total:"123.45",price_subtotal:"120",display_type:false}],
  ["account.move:501",{id:501,company_id:[1,"TNGo"],website_id:[1,"TNGo"],partner_id:partner,currency_id:[2,"USD"],move_type:"out_invoice",state:"posted",payment_state:"paid",amount_total:"123.45",amount_tax:"3.45",amount_residual:0,reversed_entry_id:false,invoice_line_ids:[601],write_date:at}],
  ["account.move.line:601",{id:601,move_id:[501,"Invoice"],company_id:[1,"TNGo"],partner_id:partner,currency_id:[2,"USD"],product_id:[301,"Lesson"],quantity:1,price_total:"123.45",price_subtotal:"120",display_type:"product",sale_line_ids:[201]}],
  ["payment.transaction:701",{id:701,company_id:[1,"TNGo"],partner_id:partner,currency_id:[2,"USD"],sale_order_ids:[101],state:"done",amount:"123.45",provider_id:[801,"Stripe"],provider_reference:"pi_booking",reference:"Native-booking-transaction-1",operation:"online_redirect",source_transaction_id:false,write_date:at}],
  ["payment.provider:801",{id:801,company_id:[1,"TNGo"],active:true,code:"stripe"}]])native.set(key,value);
 const intent={id:"pi_booking",object:"payment_intent",livemode:false,customer:mapping.stripeCustomerId,currency:"usd",amount:12345,amount_received:12345,status:"succeeded",latest_charge:"ch_booking",description:"Native-booking-transaction-1",client_secret:"DO_NOT_PERSIST"};
 const charge={id:"ch_booking",object:"charge",livemode:false,customer:mapping.stripeCustomerId,payment_intent:intent.id,currency:"usd",amount:12345,paid:true,captured:true,status:"succeeded",amount_refunded:0,disputed:false};
 const stripe=new Map([["/v1/payment_intents/"+intent.id,intent],["/v1/charges/"+charge.id,charge]]),calls=[],stripeCalls=[];
 const paymentControl={mapping,onRead:null,onStripeRead:null,unavailable:false,extraSearch:false};
 const deps={...f.deps,...f.service};
 Object.assign(deps,await load("lib/server/odoo-native-invoice-reader.ts",deps));
 for(const file of ["lib/domain/booking-payments.ts","lib/server/instructor-booking-payment-evidence.ts","lib/server/odoo-booking-payment-transport.ts","lib/server/instructor-booking-payments.ts"])
  Object.assign(deps,await load(file,deps));
 Object.assign(deps,await load("lib/server/odoo-booking-payment-reader.ts",{...deps,money:deps.nativeUsdMinor}));
 const relation=v=>Array.isArray(v)&&v.length===2&&typeof v[1]==="string"?v[0]:v;
 const nativeFetch=async(url,init)=>{
  const u=new URL(url);assert.equal(u.origin,"https://tngo-tv.odoo.com");assert.equal(init.method,"POST");assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");
  assert.equal(init.headers.authorization,"Bearer fixture_booking_key");assert.equal(init.cache,"no-store");
  const args=JSON.parse(init.body),model=u.pathname.split("/")[3],method=u.pathname.split("/")[4],request={model,method,args};
  calls.push(request);paymentControl.onRead?.(request);if(paymentControl.unavailable)throw Error("Synthetic native outage");
  let rows=[...native].filter(([key])=>key.startsWith(model+":")).map(([,v])=>v);
  if(method==="read")rows=rows.filter(v=>args.ids.includes(v.id));
  else{
   assert.equal(args.limit,101);assert.equal(args.order,"id asc");
   rows=rows.filter(v=>args.domain.every(([field,op,value])=>op==="="?relation(v[field])===value:op==="in"&&Array.isArray(v[field])&&v[field].some(id=>value.includes(id)))).sort((a,b)=>a.id-b.id).slice(0,args.limit);
   if(paymentControl.extraSearch&&model==="payment.transaction")rows=Array.from({length:101},(_,i)=>({...native.get("payment.transaction:701"),id:1000+i}));
  }
  return Response.json(rows.map(v=>Object.fromEntries(args.fields.map(k=>[k,structuredClone(v[k])]))));
 };
 const stripeRead=async path=>{stripeCalls.push(path);paymentControl.onStripeRead?.(path);assert.ok(stripe.has(path));return structuredClone(stripe.get(path));};
 const paymentOptions={getApiKey:async()=>"fixture_booking_key",fetch:nativeFetch,mappings:{get:async()=>paymentControl.mapping},stripeRead};
 const paymentReader=deps.createBookingPaymentReader({read:deps.createBookingPaymentTransport(paymentOptions),mappings:paymentOptions.mappings,stripeRead,bookings:f.source});
 const reconcile=()=>deps.observeInstructorBookingPayment(f.db,paymentReader,bookingId);
 const financial=async()=>(await f.state()).bookings[0]?.payment;
 const counts=()=>({contracts:f.raw.prepare("SELECT count(*) n FROM instructor_booking_payment_contracts").get().n,
  observations:f.raw.prepare("SELECT count(*) n FROM instructor_booking_payment_observations").get().n,
  audits:f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='instructor_booking_payment'").get().n,
  outbox:f.raw.prepare("SELECT count(*) n FROM outbox_events WHERE topic=?").get(deps.BOOKING_PAYMENT_TOPIC).n});
 function refund(minor,id=502){
  const text=(minor/100).toFixed(2);
  native.set("account.move:"+id,{...native.get("account.move:501"),id,move_type:"out_refund",amount_total:text,amount_tax:0,reversed_entry_id:[501,"Invoice"],invoice_line_ids:[]});
  native.set("payment.transaction:"+(id+300),{...native.get("payment.transaction:701"),id:id+300,sale_order_ids:[],amount:"-"+text,operation:"refund",source_transaction_id:[701,"Payment"],provider_reference:"re_booking"+id});
  stripe.set("/v1/refunds/re_booking"+id,{id:"re_booking"+id,object:"refund",payment_intent:intent.id,charge:charge.id,amount:minor,currency:intent.currency,status:"succeeded"});
  charge.amount_refunded+=minor;
 }
 return {...f,deps,bookingId,paymentMapping:mapping,paymentControl,paymentReader,paymentOptions,nativeFetch,stripeRead,intent,charge,stripe,calls,stripeCalls,reconcile,financial,counts,refund};
}
