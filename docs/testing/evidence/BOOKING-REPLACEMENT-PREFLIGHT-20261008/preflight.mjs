import {readVpsApiKey} from "../../../../integrations/odoo-candidate/catalog-service/file-store.js";
import {createHash} from "node:crypto";
import {writeFile} from "node:fs/promises";
const origin="https://tngo-tv-qa-20261008.odoo.com",expectedUuid="aff2f581-1fb0-4b2d-b93a-286a0c4386bd";
const context={allowed_company_ids:[1],website_id:1,active_test:false},sha=v=>createHash("sha256").update(v).digest("hex");
const evidence={startedAt:new Date().toISOString(),origin,expectedUuid,readOnly:true,credentialsCreated:false,productionChanged:false,nativeWrites:0,calls:[],findings:{}};
let key="",count=0,verified=false;
async function rpc(model,method,args){
 if(++count>22||!["read","search_read","get_param"].includes(method)||!['ir.config_parameter','ir.model.data','ir.model.fields','ir.actions.server','ir.model','website','appointment.type','appointment.resource','res.partner'].includes(model))throw Error("READ_BOUNDARY");
 if(method==="get_param"&&(model!=="ir.config_parameter"||args.key!=="database.uuid"))throw Error("READ_BOUNDARY");
 if(!verified&&method!=="get_param")throw Error("UUID_NOT_VERIFIED");
 const body=JSON.stringify({...args,context}),url=origin+"/json/2/"+model+"/"+method;
 const response=await fetch(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",headers:{authorization:"bearer "+key,"content-type":"application/json"},body,signal:AbortSignal.timeout(15000)});
 if(response.redirected||response.url!==url)throw Error("DESTINATION_CHANGED");
 const chunks=[];let size=0;for await(const chunk of response.body){size+=chunk.byteLength;if(size>262144)throw Error("RESPONSE_TOO_LARGE");chunks.push(chunk);}
 const raw=Buffer.concat(chunks).toString("utf8"),call={model,method,status:response.status,requestSha256:sha(body),responseSha256:sha(raw)};evidence.calls.push(call);
 if(response.status!==200)throw Error("READ_HTTP_"+response.status+"_"+model+"_"+method);
 if(!/^application\/json(?:;|$)/i.test(response.headers.get("content-type")??""))throw Error("NON_JSON_RESPONSE");
 return JSON.parse(raw);
}
const relation=value=>Array.isArray(value)&&value.length===2&&Number.isSafeInteger(value[0])?value[0]:value;
const sanitize=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,relation(v)]));
async function metadata(model,names){
 return rpc("ir.model.fields","search_read",{domain:[["model","=",model],["name","in",names]],fields:["name","ttype","relation","store","readonly"],limit:names.length+1,order:"id asc"});
}
async function inspect(model,id,fields){
 const schema=await metadata(model,fields),found=new Set(schema.map(row=>row.name)),missing=fields.filter(name=>!found.has(name));
 const rows=await rpc(model,"read",{ids:[id],fields:fields.filter(name=>found.has(name))});
 return {id,missingFields:missing,records:rows.map(sanitize)};
}
try{
 key=await readVpsApiKey();
 evidence.uuidBefore=await rpc("ir.config_parameter","get_param",{key:"database.uuid"});if(evidence.uuidBefore!==expectedUuid)throw Error("UUID_MISMATCH");verified=true;
 evidence.findings.website=await rpc("website","read",{ids:[1],fields:["id","company_id"]});evidence.findings.website=evidence.findings.website.map(sanitize);
 const resolved={};
 for(const [label,moduleName,name,model] of [['reservation','tngo_booking_operations_online','reserve_test_booking','ir.actions.server'],['cancellation','tngo_booking_operations_online','cancel_test_booking','ir.actions.server'],['reservationModel','appointment','model_appointment_type','ir.model'],['cancellationModel','calendar','model_calendar_event','ir.model'],['administratorGroup','base','group_system','res.groups']]){
  resolved[label]=await rpc("ir.model.data","search_read",{domain:[["module","=",moduleName],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc"});
 }
 evidence.findings.xmlIds=resolved;
 const fields=["x_tngo_booking_test","x_tngo_booking_request_key","x_tngo_booking_reservation","x_tngo_booking_cancellation"];
 evidence.findings.receiptFields=await metadata("calendar.event",fields);evidence.findings.missingReceiptFields=fields.filter(name=>!evidence.findings.receiptFields.some(row=>row.name===name));
 const actionIds=['reservation','cancellation'].flatMap(label=>resolved[label].length===1?[resolved[label][0].res_id]:[]);
 evidence.findings.actions=[];
 if(actionIds.length){
  const rows=await rpc("ir.actions.server","read",{ids:actionIds,fields:["id","model_id","state","group_ids","code","website_published","binding_model_id","write_date"]});
  evidence.findings.actions=rows.map(({code,...row})=>({...sanitize(row),codeSha256:typeof code==='string'?sha(code.trim()):null}));
 }
 evidence.findings.offering=await inspect("appointment.type",1,["id","active","website_id","website_published","schedule_based_on","staff_user_ids","resource_ids","manage_capacity","has_payment_step","question_ids","max_bookings","appointment_duration","min_schedule_hours","max_schedule_days","min_cancellation_hours","write_date"]);
 evidence.findings.resource=await inspect("appointment.resource",1,["id","active","company_id","capacity","shareable"]);
 evidence.findings.customer=await inspect("res.partner",61,["id","active","company_id"]);
 evidence.completed=true;
}catch(error){evidence.completed=false;evidence.error=error instanceof Error&&/^[A-Z0-9_.]+$/.test(error.message)?error.message:"PREFLIGHT_READ_FAILED";}
finally{
 if(verified){try{evidence.uuidAfter=await rpc("ir.config_parameter","get_param",{key:"database.uuid"});evidence.uuidStable=evidence.uuidAfter===expectedUuid;if(!evidence.uuidStable)evidence.completed=false;}catch{evidence.uuidStable=false;evidence.completed=false;}}
 key="";evidence.finishedAt=new Date().toISOString();await writeFile(new URL("receipt.json",import.meta.url),JSON.stringify(evidence,null,2)+"\n",{mode:0o600});
 console.log(JSON.stringify(evidence));if(!evidence.completed)process.exitCode=1;
}
