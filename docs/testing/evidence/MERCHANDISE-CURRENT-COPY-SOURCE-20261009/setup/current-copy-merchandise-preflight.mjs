
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {writeFile,access} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794";
const output=".sites-runtime/evidence/current-copy-merchandise-preflight.json";
try{await access(output);throw Error("PREFLIGHT_RECEIPT_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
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
 await identity();result.uuidBefore=true;
 result.neutralized=await rpc("ir.config_parameter","get_param",{key:"database.is_neutralized"});check(result.neutralized==="True","COPY_NOT_NEUTRALIZED");
 result.website=await rpc("website","read",{ids:[1],fields:["id","company_id","domain"]});check(result.website.length===1&&result.website[0].company_id[0]===1,"WEBSITE_SCOPE");
 result.company=await rpc("res.company","read",{ids:[1],fields:["id","currency_id"]});
 result.modules=await rpc("ir.module.module","search_read",{domain:[["name","in",["delivery","website_sale","sale_stock","base_import_module","tngo_merchandise_delivery_online","tngo_merchandise_delivery_qa20261009"]]],fields:["id","name","state"],limit:7});
 for(const name of ["delivery","website_sale","sale_stock","base_import_module"])check(result.modules.some(m=>m.name===name&&m.state==="installed"),"DEPENDENCY_UNAVAILABLE");
 result.xmlids=await rpc("ir.model.data","search_read",{domain:[["module","in",["base","sale","delivery"]],["name","in",["group_system","model_sale_order","model_choose_delivery_carrier"]]],fields:["id","module","name","model","res_id"],limit:8});
 function exact(module,name,model){const found=result.xmlids.filter(x=>x.module===module&&x.name===name&&x.model===model);check(found.length===1,"METADATA_AMBIGUOUS");return found[0].res_id;}
 result.metadata={administratorGroupId:exact("base","group_system","res.groups"),saleOrderModelId:exact("sale","model_sale_order","ir.model"),deliveryWizardModelId:exact("delivery","model_choose_delivery_carrier","ir.model")};
 result.existingCustomFields=await rpc("ir.model.fields","search_read",{domain:[["model","=","sale.order"],["name","in",["x_tngo_merchandise_test_order","x_tngo_delivery_confirmation"]]],fields:["id","name","model","ttype","state","groups"],limit:3});
 result.existingXmlids=await rpc("ir.model.data","search_read",{domain:[["module","in",["tngo_merchandise_delivery_online","tngo_merchandise_delivery_qa20261009","tngo_merchandise_fixture_20261009"]]],fields:["id","module","name","model","res_id"],limit:30});
 check(result.existingCustomFields.length===0&&result.existingXmlids.length===0,"EXISTING_PRIVATE_ARTIFACT");
 result.usd=await rpc("res.currency","search_read",{domain:[["name","=","USD"],["active","=",true]],fields:["id","name","active","rounding","decimal_places"],limit:2});check(result.usd.length===1&&result.usd[0].rounding===0.01&&result.usd[0].decimal_places===2,"USD_UNVERIFIED");
 result.country=await rpc("res.country","search_read",{domain:[["code","=","US"]],fields:["id","code"],limit:2});check(result.country.length===1,"COUNTRY_AMBIGUOUS");
 result.warehouse=await rpc("stock.warehouse","search_read",{domain:[["company_id","=",1],["active","=",true]],fields:["id","company_id","lot_stock_id"],limit:2});check(result.warehouse.length===1&&result.warehouse[0].lot_stock_id,"WAREHOUSE_AMBIGUOUS");
 result.location=await rpc("stock.location","read",{ids:[result.warehouse[0].lot_stock_id[0]],fields:["id","company_id","usage","active"]});check(result.location.length===1&&result.location[0].usage==="internal"&&result.location[0].company_id[0]===1&&result.location[0].active===true,"LOCATION_UNVERIFIED");
 result.selection={usdId:result.usd[0].id,countryId:result.country[0].id,warehouseId:result.warehouse[0].id,locationId:result.location[0].id};
 result.outgoingMail=await rpc("mail.mail","search_count",{domain:[["state","=","outgoing"]]});
 await identity();result.uuidAfter=true;result.nativeWrites=0;result.outcome="verified";
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"PREFLIGHT_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,metadata:result.metadata,selection:result.selection,receipt:output}));}
