
import {resolve} from "node:path";
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {writeFile,access,readFile} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794";
const output=".sites-runtime/evidence/current-copy-merchandise-unpaid-readback.json";
try{await access(output);throw Error("READBACK_RECEIPT_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
const result={recordedAt:new Date().toISOString(),origin,uuid,operations:[],created:[],publicationChanged:false,externalActivation:false,outcome:"pending"};
const persist=()=>writeFile(output,JSON.stringify(result,null,2)+"\n",{mode:0o600});
function check(value,code){if(!value)throw Error(code);}
const key=await readVpsApiKey();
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


try{
 const fixtureReceipt=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-fixture.json","utf8"));
 check(fixtureReceipt.outcome==="prepared_private"&&fixtureReceipt.uuid===uuid&&fixtureReceipt.origin===origin,"FIXTURE_CHANGED");
 check(process.argv[2],"CONNECTED_RECEIPT_REQUIRED");
 const connectedPath=resolve(process.argv[2]);
 check(connectedPath.startsWith(resolve(".sites-runtime")+"/task12-current-copy-connected-")&&connectedPath.endsWith("/connected.json"),"CONNECTED_PATH_INVALID");
 const connected=JSON.parse(await readFile(connectedPath,"utf8"));
 check(connected.status==="pass"&&connected.uuid===uuid&&connected.nativeOrigin===origin&&Number.isSafeInteger(connected.nativeOrderId),"CONNECTED_RECEIPT_CHANGED");
 check(JSON.stringify(connected.fixture)===JSON.stringify(fixtureReceipt.fixture),"CONNECTED_FIXTURE_CHANGED");
 const f=fixtureReceipt.fixture;
 result.connectedReceipt=connectedPath;result.applicationTotals=connected.confirmed.totals;
 await identity();result.uuidBefore=true;
 const [order]=await rpc("sale.order","read",{ids:[connected.nativeOrderId],fields:["id","state","company_id","website_id","partner_id","partner_shipping_id","client_order_ref","currency_id","pricelist_id","order_line","amount_untaxed","amount_total","amount_tax","carrier_id","transaction_ids","invoice_ids","picking_ids","x_tngo_merchandise_test_order","x_tngo_delivery_confirmation"]});
 check(order.state==="draft"&&order.company_id[0]===1&&order.website_id[0]===1&&order.partner_id[0]===f.partnerId&&order.partner_shipping_id[0]===f.shippingPartnerId&&order.currency_id[0]===fixtureReceipt.selection.usdId&&order.pricelist_id[0]===f.pricelistId&&order.carrier_id[0]===f.carrierId&&order.x_tngo_merchandise_test_order===true,"ORDER_SCOPE_CHANGED");
 check(order.transaction_ids.length===0&&order.invoice_ids.length===0&&order.picking_ids.length===0&&order.x_tngo_delivery_confirmation,"UNPAID_ORDER_CHANGED");
 check(Math.round(order.amount_total*100)===connected.confirmed.totals.totalMinor&&Math.round(order.amount_tax*100)===connected.confirmed.totals.taxMinor&&order.amount_tax===0,"TOTALS_CHANGED");
 result.order=order;
 result.lines=await rpc("sale.order.line","read",{ids:order.order_line,fields:["id","order_id","product_id","product_uom_qty","price_unit","price_subtotal","price_total","is_delivery"]});
 check(result.lines.length===2&&result.lines.every(l=>l.order_id[0]===order.id),"LINES_CHANGED");
 const productLine=result.lines.find(l=>l.product_id[0]===f.productId&&!l.is_delivery),deliveryLine=result.lines.find(l=>l.product_id[0]===fixtureReceipt.deliveryProduct&&l.is_delivery);
 check(productLine?.product_uom_qty===2&&Math.round(productLine.price_subtotal*100)===connected.confirmed.totals.subtotalMinor&&Math.round(deliveryLine?.price_total*100)===connected.confirmed.totals.shippingMinor,"LINE_TOTALS_CHANGED");
 result.products=await rpc("product.product","read",{ids:[f.productId,fixtureReceipt.deliveryProduct],fields:["id","active","website_published","free_qty"]});
 result.carrier=await rpc("delivery.carrier","read",{ids:[f.carrierId],fields:["id","active","website_published"]});
 check(result.products.length===2&&result.products.every(v=>v.active&&v.website_published===false)&&result.carrier.length===1&&result.carrier[0].active&&result.carrier[0].website_published===false,"PUBLICATION_CHANGED");
 await identity();result.uuidAfter=true;result.nativeWrites=0;result.outcome="verified_unpaid";
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"READBACK_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,orderId:result.order?.id,totals:result.applicationTotals,receipt:output}));}
