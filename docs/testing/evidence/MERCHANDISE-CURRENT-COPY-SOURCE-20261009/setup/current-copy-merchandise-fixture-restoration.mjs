
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {writeFile,readFile,access} from "node:fs/promises";
import {resolve} from "node:path";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794",output=".sites-runtime/evidence/current-copy-merchandise-fixture-restoration.json";
try{await access(output);throw Error("RESTORATION_RECEIPT_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
const result={recordedAt:new Date().toISOString(),origin,uuid,operations:[],mutations:[],outcome:"pending",scope:"Only synthetic records created by Task12 connected acceptance; no unlink or copied business changes"};
const persist=()=>writeFile(output,JSON.stringify(result,null,2)+"\n",{mode:0o600});
function check(v,c){if(!v)throw Error(c);}const key=await readVpsApiKey();
async function rpc(model,method,args){
 const op={model,method,status:null};result.operations.push(op);await persist();
 const url=origin+"/json/2/"+model+"/"+method;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
 try{
 await new Promise(resolve=>setTimeout(resolve,250));
 const response=await fetch(url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({...args,context:{allowed_company_ids:[1],website_id:1,active_test:false,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true}}),redirect:"error",credentials:"omit",signal:controller.signal});
 op.status=response.status;await persist();
 check(response.status===200&&!response.redirected&&response.url===url,"RPC_STATUS_"+model+"_"+method+"_"+response.status);
 check(/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??"")&&response.body,"RPC_CONTENT");
 const reader=response.body.getReader();let bytes=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;check(bytes<=131072,"RPC_SIZE");chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }finally{clearTimeout(timer);await persist();}
}

async function identity(){check(await rpc("ir.config_parameter","get_param",{key:"database.uuid"})===uuid,"DATABASE_CHANGED");}
async function change(model,method,args){await identity();result.mutations.push({model,method,ids:args.ids,outcome:"pending"});await persist();const value=await rpc(model,method,args);result.mutations.at(-1).outcome="acknowledged";await persist();return value;}
try{
 const fixtureReceipt=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-fixture.json","utf8"));
 check(fixtureReceipt.outcome==="prepared_private"&&fixtureReceipt.uuid===uuid&&fixtureReceipt.origin===origin,"FIXTURE_CHANGED");
 check(process.argv[2],"CONNECTED_RECEIPT_REQUIRED");
 const connectedPath=resolve(process.argv[2]);
 check(connectedPath.startsWith(resolve(".sites-runtime")+"/task12-current-copy-connected-")&&connectedPath.endsWith("/connected.json"),"CONNECTED_PATH_INVALID");
 const connected=JSON.parse(await readFile(connectedPath,"utf8"));
 check(connected.status==="pass"&&connected.uuid===uuid&&connected.nativeOrigin===origin&&Number.isSafeInteger(connected.nativeOrderId),"CONNECTED_RECEIPT_CHANGED");
 check(JSON.stringify(connected.fixture)===JSON.stringify(fixtureReceipt.fixture),"CONNECTED_FIXTURE_CHANGED");
 result.fixtureReceipt=".sites-runtime/evidence/current-copy-merchandise-private-fixture.json";result.connectedReceipt=connectedPath;result.fixture=fixtureReceipt.fixture;result.nativeOrderId=connected.nativeOrderId;
 const f=fixtureReceipt.fixture,productId=f.productId,deliveryProductId=fixtureReceipt.deliveryProduct,quantId=fixtureReceipt.quant,locationId=fixtureReceipt.selection.locationId;
 for(const [model,id] of [["res.partner",f.partnerId],["res.partner",f.shippingPartnerId],["product.product",productId],["product.product",deliveryProductId],["stock.quant",quantId],["product.pricelist",f.pricelistId],["delivery.carrier",f.carrierId]])check(fixtureReceipt.created.some(r=>r.model===model&&r.id===id),"UNOWNED_FIXTURE_ID");
 await identity();result.uuidBefore=true;
 const [order]=await rpc("sale.order","read",{ids:[connected.nativeOrderId],fields:["id","state","company_id","website_id","partner_id","partner_shipping_id","x_tngo_merchandise_test_order","invoice_ids","transaction_ids","picking_ids"]});
 check(order.state==="draft"&&order.company_id[0]===1&&order.website_id[0]===1&&order.partner_id[0]===f.partnerId&&order.partner_shipping_id[0]===f.shippingPartnerId&&order.x_tngo_merchandise_test_order===true&&order.invoice_ids.length===0&&order.transaction_ids.length===0&&order.picking_ids.length===0,"ORDER_SCOPE_CHANGED");result.orderPrestate=order;
 const [quant]=await rpc("stock.quant","read",{ids:[quantId],fields:["id","product_id","location_id","quantity","reserved_quantity"]});
 check(quant.product_id[0]===productId&&quant.location_id[0]===locationId&&quant.quantity===10&&quant.reserved_quantity===0,"STOCK_SCOPE_CHANGED");result.quantPrestate=quant;
 result.productPrestate=await rpc("product.product","read",{ids:[productId,deliveryProductId],fields:["id","active","website_published","company_id","website_id"]});
 check(result.productPrestate.every(p=>p.active===true&&p.website_published===false&&p.company_id[0]===1&&p.website_id[0]===1),"PRODUCT_SCOPE_CHANGED");
 await change("sale.order","action_cancel",{ids:[connected.nativeOrderId]});
 await change("stock.quant","write",{ids:[quantId],vals:{inventory_quantity:0}});
 await change("stock.quant","action_apply_inventory",{ids:[quantId]});
 for(const [model,ids] of [["delivery.carrier",[f.carrierId]],["product.product",[productId,deliveryProductId]],["product.pricelist",[f.pricelistId]],["res.partner",[f.partnerId,f.shippingPartnerId]]])await change(model,"write",{ids,vals:{active:false}});
 result.orderAfter=await rpc("sale.order","read",{ids:[connected.nativeOrderId],fields:["id","state","invoice_ids","transaction_ids","picking_ids","x_tngo_delivery_confirmation"]});
 result.quantAfter=await rpc("stock.quant","read",{ids:[quantId],fields:["id","quantity","reserved_quantity"]});
 check(result.orderAfter[0].state==="cancel"&&result.quantAfter[0].quantity===0&&result.quantAfter[0].reserved_quantity===0,"RESTORATION_UNVERIFIED");
 result.archiveReadback=[];
 for(const [model,ids] of [["delivery.carrier",[f.carrierId]],["product.product",[productId,deliveryProductId]],["product.pricelist",[f.pricelistId]],["res.partner",[f.partnerId,f.shippingPartnerId]]]){
  const records=await rpc(model,"read",{ids,fields:["id","active"]});check(records.length===ids.length&&records.every(r=>r.active===false),"ARCHIVE_UNVERIFIED");result.archiveReadback.push({model,records});
 }
 await identity();result.uuidAfter=true;result.outcome="restored_verified";result.retained="Private schema/actions, synthetic cancelled order/receipt, inventory adjustment history, archived synthetic records, XMLIDs and application evidence; no deletes";
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"RESTORATION_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,mutations:result.mutations,receipt:output}));}
