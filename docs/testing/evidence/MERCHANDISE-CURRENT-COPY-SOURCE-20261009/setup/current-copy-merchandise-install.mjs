
import {createHash} from "node:crypto";
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {readFile,writeFile,access} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794";
const stage=process.argv[2];if(!["base","private"].includes(stage))throw Error("EXACT_INSTALL_STAGE_REQUIRED");
const output=".sites-runtime/evidence/current-copy-merchandise-"+(stage==="base"?"base":"private")+"-install.json";
try{await access(output);throw Error("INSTALL_RECEIPT_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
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
 const preflight=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-preflight.json","utf8"));
 check(preflight.outcome==="verified"&&preflight.uuid===uuid&&preflight.origin===origin,"PREFLIGHT_CHANGED");
 const artifact=JSON.parse(await readFile(".sites-runtime/current-copy-merchandise-install-artifact.json","utf8"))[stage];
 const sha=value=>createHash("sha256").update(value).digest("hex");
 for(const [file,hash] of Object.entries(artifact.files))check(sha(await readFile(file))===hash,"SOURCE_CHANGED");
 const zip=await readFile(artifact.zip);check(sha(zip)===artifact.zipSha256,"ZIP_CHANGED");
 result.artifact=artifact;result.metadata=preflight.metadata;
 const {administratorGroupId,deliveryWizardModelId}=preflight.metadata;
 if(stage==="private"){
  const base=JSON.parse(await readFile(".sites-runtime/evidence/current-copy-merchandise-base-install.json","utf8"));
  check(base.outcome==="installed_verified"&&base.uuid===uuid&&base.origin===origin,"BASE_INSTALL_UNVERIFIED");
  result.baseDescriptor=base.descriptor;
 }
 await identity();result.uuidBefore=true;
 result.prestate=await rpc("ir.model.data","search_read",{domain:[["module","=",artifact.module]],fields:["id","name","model","res_id"],limit:10});check(result.prestate.length===0,"MODULE_ALREADY_EXISTS");
 if(stage==="base"){
  result.fieldPrestate=await rpc("ir.model.fields","search_read",{domain:[["model","=","sale.order"],["name","in",["x_tngo_merchandise_test_order","x_tngo_delivery_confirmation"]]],fields:["id","name"],limit:3});check(result.fieldPrestate.length===0,"FIELDS_ALREADY_EXIST");
 }
 await identity();result.wizardCreateAttempted=true;await persist();
 const ids=await rpc("base.import.module","create",{vals_list:[{module_file:zip.toString("base64"),force:false,with_demo:false}]});check(Array.isArray(ids)&&ids.length===1&&Number.isSafeInteger(ids[0]),"WIZARD_UNCONFIRMED");result.wizardId=ids[0];await persist();
 result.dependencies=await rpc("base.import.module","get_dependencies_to_install_names",{ids});check(Array.isArray(result.dependencies)&&result.dependencies.length===0,"UNEXPECTED_DEPENDENCY");
 await identity();result.importAttempted=true;await persist();
 result.importResult=await rpc("base.import.module","import_module",{ids});await persist();await identity();
 const descriptors=await rpc("ir.model.data","search_read",{domain:[["module","=",artifact.module],["name","=",artifact.actionXmlid]],fields:["id","name","model","res_id"],limit:2});check(descriptors.length===1&&descriptors[0].model==="ir.actions.server","ACTION_UNCONFIRMED");
 const [a]=await rpc("ir.actions.server","read",{ids:[descriptors[0].res_id],fields:["id","model_id","state","group_ids","binding_model_id","website_published","code"]});
 const codeSha256=sha(a.code.trim());result.action={...a,code:undefined,codeSha256};
 check(codeSha256===artifact.codeSha256&&a.model_id[0]===deliveryWizardModelId&&a.state==="code"&&JSON.stringify(a.group_ids)===JSON.stringify([administratorGroupId])&&a.binding_model_id===false&&a.website_published===false,"ACTION_SCOPE_CHANGED");
 result.descriptor={actionId:a.id,modelId:deliveryWizardModelId,administratorGroupId};
 result.fields=await rpc("ir.model.fields","search_read",{domain:[["model","=","sale.order"],["name","in",["x_tngo_merchandise_test_order","x_tngo_delivery_confirmation"]]],fields:["id","name","model","ttype","state","groups","copied","store","readonly"],limit:3});
 check(result.fields.length===2&&result.fields.every(f=>f.state==="manual"&&JSON.stringify(f.groups)===JSON.stringify([administratorGroupId])&&f.copied===false&&f.store===true),"FIELD_SCOPE_CHANGED");
 check(result.fields.find(f=>f.name==="x_tngo_merchandise_test_order")?.ttype==="boolean"&&result.fields.find(f=>f.name==="x_tngo_delivery_confirmation")?.ttype==="json","FIELD_TYPE_CHANGED");
 result.module=await rpc("ir.module.module","search_read",{domain:[["name","=",artifact.module]],fields:["id","name","state","installed_version"],limit:2});check(result.module.length===1&&result.module[0].state==="installed","MODULE_NOT_INSTALLED");
 if(stage==="private"){
  const [baseAction]=await rpc("ir.actions.server","read",{ids:[result.baseDescriptor.actionId],fields:["id","code"]});
  check(sha(baseAction.code.trim())==="7ae3eaecd30002638edc7b92a084a3974e47735be9be4e6bd90c7c0371edef2e","BASE_ACTION_CHANGED");
 }
 await identity();result.uuidAfter=true;result.outcome="installed_verified";
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"IMPORT_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,descriptor:result.descriptor,receipt:output}));}
