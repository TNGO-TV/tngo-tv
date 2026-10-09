
import {readVpsApiKey} from "../integrations/odoo-candidate/catalog-service/file-store.js";
import {writeFile,access} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794";
const output=".sites-runtime/evidence/current-copy-merchandise-final-state.json";
try{await access(output);throw Error("FINAL_STATE_ALREADY_EXISTS");}catch(e){if(e.code!=="ENOENT")throw e;}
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
 result.neutralized=await rpc("ir.config_parameter","get_param",{key:"database.is_neutralized"});check(result.neutralized==="True","NEUTRALIZATION_CHANGED");
 result.outgoingMailCount=await rpc("mail.mail","search_count",{domain:[["state","=","outgoing"]]});check(result.outgoingMailCount===0,"OUTGOING_MAIL_PRESENT");
 result.activeJobs=await rpc("ir.cron","search_read",{domain:[["active","=",true]],fields:["id","name","active","user_id","ir_actions_server_id"],limit:20});
 check(JSON.stringify(result.activeJobs.map(j=>j.id).sort((a,b)=>a-b))==="[1,5]","ACTIVE_JOB_INVENTORY_CHANGED");
 result.stripeModule=await rpc("ir.module.module","search_read",{domain:[["name","=","payment_stripe"]],fields:["id","name","state"],limit:2});check(result.stripeModule.length===1&&result.stripeModule[0].state==="uninstalled","PAYMENT_MODULE_CHANGED");
 result.company1Providers=await rpc("payment.provider","search_read",{domain:[["company_id","=",1]],fields:["id","company_id","code","is_live","is_published"],limit:100});
 check(result.company1Providers.length>0&&result.company1Providers.every(p=>p.company_id[0]===1&&p.is_live===false&&p.is_published===false),"PROVIDER_CHANGED");
 await identity();result.uuidAfter=true;result.nativeWrites=0;result.outcome="verified";result.nativeWindowReleased=true;
}catch(e){result.outcome="incomplete";result.error=/^[A-Z0-9_.]+$/.test(e.message)?e.message:"FINAL_READBACK_UNAVAILABLE";process.exitCode=1;}
finally{await persist();console.log(JSON.stringify({outcome:result.outcome,error:result.error,outgoingMailCount:result.outgoingMailCount,activeJobs:result.activeJobs?.map(j=>({id:j.id,name:j.name})),stripeState:result.stripeModule?.[0]?.state,providers:result.company1Providers?.length,receipt:output}));}
