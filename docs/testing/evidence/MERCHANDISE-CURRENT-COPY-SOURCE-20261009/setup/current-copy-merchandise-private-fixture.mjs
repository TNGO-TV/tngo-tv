
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {readFile,writeFile,access} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794";
const output=".sites-runtime/evidence/current-copy-merchandise-private-fixture.json";
try{await access(output);throw Error("FIXTURE_RECEIPT_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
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
async function create(model,values){
 await identity();result.creationAttempts??=[];const attempt={model,values,status:"pending"};result.creationAttempts.push(attempt);await persist();const ids=await rpc(model,"create",{vals_list:[values]});check(Array.isArray(ids)&&ids.length===1&&Number.isSafeInteger(ids[0]),"CREATE_UNCONFIRMED");
 attempt.status="confirmed";attempt.id=ids[0];result.created.push({model,id:ids[0]});await persist();return ids[0];
}
try{
 const preflight=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-preflight.json","utf8"));
 const install=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-private-install.json","utf8"));
 check(preflight.outcome==="verified"&&preflight.uuid===uuid&&preflight.origin===origin,"PREFLIGHT_CHANGED");
 check(install.outcome==="installed_verified"&&install.uuid===uuid&&install.origin===origin,"INSTALL_CHANGED");
 const {usdId,countryId,locationId}=preflight.selection;
 result.selection=preflight.selection;
 await identity();result.uuidBefore=true;
 const current=await rpc("ir.model.data","search_read",{domain:[["module","=","tngo_merchandise_fixture_20261009"]],fields:["id","name","model","res_id"],limit:10});check(current.length===0,"FIXTURE_ALREADY_EXISTS");result.xmlidPrestate=current;
 const [location]=await rpc("stock.location","read",{ids:[locationId],fields:["id","usage","company_id"]});check(location?.usage==="internal"&&location.company_id[0]===1,"LOCATION_CHANGED");
 result.company=await rpc("res.company","read",{ids:[1],fields:["id","currency_id"]});
 const prefix="TNGo QA private delivery 7b5caf59";
 result.customer=await create("res.partner",{name:prefix+" customer",company_id:1,email:false});
 result.shipping=await create("res.partner",{name:prefix+" recipient",parent_id:result.customer,company_id:1,email:false,type:"delivery",street:"45 Synthetic Test Street",city:"Test City",zip:"10001",country_id:countryId});
 result.product=await create("product.product",{name:prefix+" product",company_id:1,type:"consu",is_storable:true,website_id:1,website_published:false,list_price:25,taxes_id:[[5,0,0]]});
 result.deliveryProduct=await create("product.product",{name:prefix+" shipping service",company_id:1,type:"service",website_id:1,website_published:false,list_price:5,taxes_id:[[5,0,0]]});
 result.pricelist=await create("product.pricelist",{name:prefix+" USD",company_id:1,currency_id:usdId,item_ids:[[0,0,{applied_on:"0_product_variant",product_id:result.product,compute_price:"fixed",fixed_price:25}]]});
 result.carrier=await create("delivery.carrier",{name:prefix+" fixed carrier",company_id:1,website_id:1,website_published:false,product_id:result.deliveryProduct,delivery_type:"fixed",fixed_price:5});
 result.quant=await create("stock.quant",{product_id:result.product,location_id:locationId,inventory_quantity:10});
 await identity();result.inventoryApplyAttempted=true;await persist();result.inventoryApplyResult=await rpc("stock.quant","action_apply_inventory",{ids:[result.quant]});await persist();
 const map={customer:["res.partner",result.customer],shipping:["res.partner",result.shipping],product:["product.product",result.product],pricelist:["product.pricelist",result.pricelist],carrier:["delivery.carrier",result.carrier]};
 for(const [name,[model,res_id]] of Object.entries(map))await create("ir.model.data",{module:"tngo_merchandise_fixture_20261009",name,model,res_id,noupdate:true});
 result.products=await rpc("product.product","read",{ids:[result.product,result.deliveryProduct],fields:["id","company_id","website_id","website_published","active","free_qty","write_date"]});
 check(result.products.every(p=>p.company_id[0]===1&&p.website_id[0]===1&&p.website_published===false&&p.active===true),"PRODUCT_SCOPE");
 check(result.products.find(p=>p.id===result.product).free_qty===10,"STOCK_UNVERIFIED");
 result.carrierRead=await rpc("delivery.carrier","read",{ids:[result.carrier],fields:["id","company_id","website_id","website_published","active","product_id","fixed_price"]});
 check(result.carrierRead[0].website_published===false,"CARRIER_PUBLISHED");
 result.fixture={productId:result.product,carrierId:result.carrier,partnerId:result.customer,shippingPartnerId:result.shipping,pricelistId:result.pricelist};
 await identity();result.uuidAfter=true;result.outcome="prepared_private";
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"FIXTURE_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,fixture:result.fixture,created:result.created,receipt:output}));}
