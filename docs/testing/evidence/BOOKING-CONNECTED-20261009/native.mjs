import {readVpsApiKey} from "../../../../integrations/odoo-candidate/catalog-service/file-store.js";
import {writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
export const origin="https://tngo-tv-qa-20261009.odoo.com",uuid="7b5caf59-f1b2-4360-ad45-d40e02741794",context={allowed_company_ids:[1],website_id:1,active_test:false};
export const sha=v=>createHash("sha256").update(v).digest("hex");
export async function client(name){
 const key=await readVpsApiKey(),receipt={startedAt:new Date().toISOString(),origin,expectedUuid:uuid,calls:[]};let last=0;
 const save=()=>writeFileSync(new URL(name+".json",import.meta.url),JSON.stringify(receipt,null,2)+"\n");
 async function rpc(model,method,args){
  const wait=Math.max(0,650-(Date.now()-last));if(wait)await new Promise(r=>setTimeout(r,wait));last=Date.now();
  const url=origin+"/json/2/"+model+"/"+method;
  const res=await fetch(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify({...args,context:{...context,...args.context}}),signal:AbortSignal.timeout(15000)});
  if(res.url!==url||res.redirected)throw Error("DESTINATION_CHANGED");const chunks=[];let size=0;for await(const part of res.body){size+=part.byteLength;if(size>1048576)throw Error("RESPONSE_BOUND");chunks.push(part);}const raw=Buffer.concat(chunks).toString("utf8");
  receipt.calls.push({model,method,status:res.status,responseSha256:sha(raw),at:new Date().toISOString()});save();
  if(res.status!==200){let error;try{error=JSON.parse(raw);}catch{}receipt.nativeError={name:error?.name,message:String(error?.message??"HTTP failure").slice(0,16000)};save();throw Error("NATIVE_HTTP_"+res.status);}
  return JSON.parse(raw);
 }
 const identity=async()=>{const id=await rpc("ir.config_parameter","get_param",{key:"database.uuid"});if(id!==uuid)throw Error("UUID_CHANGED");return id;};
 const finish=()=>{receipt.endedAt=new Date().toISOString();save();console.log(JSON.stringify({file:name+".json",completed:receipt.completed??false,failure:receipt.failure??null,calls:receipt.calls.length}));};
 return {rpc,identity,receipt,save,finish};
}
