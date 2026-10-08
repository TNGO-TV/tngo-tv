import assert from "node:assert/strict";
import fs from "node:fs";
import {creatorPostingFixture} from "./creator-native-posting-fixture.mjs";
import {load} from "../helpers/studios-fixture.mjs";
export async function creatorBridgeFixture(t){
 const f=await creatorPostingFixture(t),deps={...f.deps};
 for(const file of ["lib/server/creator-posting-bridge.ts","lib/server/creator-posting-bridge-client.ts","lib/server/creator-posting-vps-bridge.ts"])Object.assign(deps,await load(file,deps));
 const code=fs.readFileSync("integrations/odoo/online/tngo_creator_billing_online/actions/post_invoice.xml","utf8").split("<![CDATA[")[1].split("]]>")[0].trim();
 const descriptor={schemaVersion:1,actionId:424,actionCodeSha256:deps.CREATOR_POSTING_ACTION_SHA256,config:f.config};
 const metadata={
  "ir.model.data":[{id:901,module:"tngo_creator_billing_online",name:"post_test_creator_invoice",model:"ir.actions.server",res_id:424},
   {id:902,module:"base",name:"model_res_company",model:"ir.model",res_id:20},{id:903,module:"base",name:"group_system",model:"res.groups",res_id:4}],
  "ir.actions.server":[{id:424,model_id:20,group_ids:[4],state:"code",code}],
  "res.company":[{id:1,x_tngo_creator_test_config:f.config}],
  "website":[{id:1,company_id:1}],
 };
 const worker=deps.createCreatorPostingBridgeService({db:f.db}),requests=[],nativeCalls=[];
 const bridgeControl={descriptor,loseConfirm:false,onWorker:null,onNative:null};
 const client=deps.createCreatorPostingBridgeClient({origin:"https://tngo.tv",token:"c".repeat(64),fetch:async(url,init)=>{
  assert.equal(url,"https://tngo.tv/api/internal/odoo/creator-invoices");assert.equal(init.headers.authorization,"Bearer "+"c".repeat(64));
  assert.equal(init.redirect,"error");assert.equal(init.credentials,"omit");const body=JSON.parse(init.body);requests.push(structuredClone(body));
  await bridgeControl.onWorker?.(body);
  try{const result=await worker.handle(body);if(body.operation==="confirm"&&bridgeControl.loseConfirm){bridgeControl.loseConfirm=false;throw Error("lost acknowledgement");}return Response.json(result);}
  catch(error){if(error.message==="lost acknowledgement")throw error;return Response.json({code:error.code},{status:error.status??409});}
 }});
 const nativeFetch=async(url,init)=>{
  const path=new URL(url).pathname,args=JSON.parse(init.body);nativeCalls.push({path,args:structuredClone(args)});await bridgeControl.onNative?.(path,args);
  if(path==="/json/2/ir.actions.server/run")return f.nativeFetch(url,init);
  const [,,,model,method]=path.split("/");
  if(!metadata[model])return f.nativeFetch(url,init);
  let selected=metadata[model];
  if(method==="read")selected=selected.filter(row=>args.ids.includes(row.id));
  else{assert.equal(method,"search_read");assert.equal(args.limit,2);assert.equal(args.order,"id asc");selected=selected.filter(row=>args.domain.every(([field,op,value])=>op==="="&&row[field]===value)).slice(0,2);}
  return Response.json(selected.map(row=>Object.fromEntries(args.fields.map(key=>[key,structuredClone(row[key])]))));
 };
 let state=null;
 const journal={transaction:async fn=>fn({read:async()=>structuredClone(state),write:async value=>{state=structuredClone(value);}})};
 const options={origin:"https://tngo.tv",client,descriptor:async()=>bridgeControl.descriptor,journal,getApiKey:async()=>"synthetic_native_key",nativeFetch};
 const bridge=deps.createCreatorPostingVpsBridge(options);
 return {...f,deps,worker,client,bridge,bridgeOptions:options,metadata,descriptor,requests,nativeCalls,bridgeControl,journalState:()=>structuredClone(state),setJournal:v=>{state=structuredClone(v);}};
}
