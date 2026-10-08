import {CommerceError} from "../domain/commerce-policy";
export const ONLINE_CHECKOUT_SOURCE_SHA256="97b8c8287075aed135eaa7b523998663789956c6c34a789a4615d624bb1e3dd4";
export type OdooOnlineCheckoutDescriptor={actionId:number;modelId:number;administratorGroupId:number};
export type NativeCheckoutPreparation={
 expected:{nativeOrderId:number;partnerId:number;shippingPartnerId:number;providerId:number;paymentMethodId:number;totalMinor:number;
 orderRevision:string;addressRevision:string;orderFingerprint:string;addressFingerprint:string;
 deliveryConfirmation:null|{operationKey:string;requestSha256:string};currency:"USD";companyId:1;websiteId:1;operationKey:string;mode:"test"};
 requestSha256:string;orderSnapshot:unknown[];addressSnapshot:unknown[];
};
export type NativeCheckoutPrepared={operationKey:string;nativeOrderId:number;transactionId:number;prepared:true;mode:"test"};
type Row=Record<string,unknown>;
export type OdooOnlineCheckoutRpc=(model:string,method:"read"|"search_read"|"run",args:Row)=>Promise<unknown>;
const CONTEXT={allowed_company_ids:[1],website_id:1,mail_create_nosubscribe:true,mail_create_nolog:true,tracking_disable:true};
const object=(v:unknown):v is Row=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:unknown,keys:string):v is Row=>object(v)&&Object.keys(v).sort().join(" ")===keys.split(" ").sort().join(" ");
const positive=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const minor=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;
const digest=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const timestamp=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))),n=>n.toString(16).padStart(2,"0")).join("");
const fail=(code="INVALID_CHECKOUT_REQUEST"):never=>{throw new CommerceError(code,409);};
const relation=(v:unknown)=>{const n=Array.isArray(v)?v[0]:v;return positive(n)?n:fail("NATIVE_ONLINE_ACTION_CHANGED");};
export function validateOnlineCheckoutDescriptor(v:unknown):Readonly<OdooOnlineCheckoutDescriptor>{
 if(!exact(v,"actionId modelId administratorGroupId")||!Object.values(v).every(positive))fail("NATIVE_ONLINE_ACTION_NOT_CONFIGURED");
 return Object.freeze({...v as Row}) as Readonly<OdooOnlineCheckoutDescriptor>;
}
/** Captures accepted server-side evidence before awaiting anything. Never derive this from an unreviewed browser amount. */
export async function validateNativeCheckoutPreparation(input:unknown):Promise<NativeCheckoutPreparation>{
 let v:unknown;try{v=structuredClone(input);}catch{fail();}
 if(!exact(v,"expected requestSha256 orderSnapshot addressSnapshot"))fail();
 const p=v as Row,e=p.expected;
 if(!exact(e,"nativeOrderId partnerId shippingPartnerId providerId paymentMethodId totalMinor orderRevision addressRevision orderFingerprint addressFingerprint deliveryConfirmation currency companyId websiteId operationKey mode"))fail();
 const expected=e as Row;
 if(![expected.nativeOrderId,expected.partnerId,expected.shippingPartnerId,expected.providerId,expected.paymentMethodId,expected.totalMinor].every(positive)||expected.companyId!==1||expected.websiteId!==1||expected.currency!=="USD"||expected.mode!=="test"||!timestamp(expected.orderRevision)||!timestamp(expected.addressRevision)||![expected.orderFingerprint,expected.addressFingerprint,p.requestSha256].every(digest)||typeof expected.operationKey!=="string"||!/^tngo:merchandise:checkout:merch_[a-f0-9]{64}$/.test(expected.operationKey))fail();
 const order=p.orderSnapshot,address=p.addressSnapshot;
 if(!Array.isArray(order)||order.length!==13||!Array.isArray(address)||address.length!==12)fail();
 const o=order as unknown[],a=address as unknown[],key=expected.operationKey as string;
 if(o[0]!==expected.nativeOrderId||o[1]!==1||o[2]!==1||o[3]!==expected.partnerId||o[4]!==expected.shippingPartnerId||o[5]!==key.replace(":checkout:",":")||!["draft","sent"].includes(String(o[6]))||o[7]!=="USD"||![o[8],o[9],o[10]].every(minor)||Number(o[8])+Number(o[9])!==o[10]||o[10]!==expected.totalMinor||o[11]!==expected.orderRevision||!Array.isArray(o[12])||!o[12].length||o[12].length>21)fail();
 const lines=o[12] as unknown[][];
 if(lines.some(line=>!Array.isArray(line)||line.length!==9||![line[0],line[1],line[2],line[3]].every(positive)||line[1]!==expected.nativeOrderId||![line[4],line[5],line[6],line[7]].every(minor)||typeof line[8]!=="boolean")||new Set(lines.map(line=>line[0])).size!==lines.length||lines.some((line,i)=>i>0&&Number(lines[i-1][0])>=Number(line[0])))fail();
 if(a[0]!==expected.shippingPartnerId||![null,1].includes(a[1] as number|null)||(expected.shippingPartnerId!==expected.partnerId&&a[2]!==expected.partnerId)||a[3]!==true||a.slice(4,9).some(s=>typeof s!=="string"||s.length>240)||!positive(a[9])||a[10]!==null&&!positive(a[10])||a[11]!==expected.addressRevision)fail();
 const prior=expected.deliveryConfirmation;
 if(prior!==null&&(!exact(prior,"operationKey requestSha256")||!digest(prior.requestSha256)||typeof prior.operationKey!=="string"||!new RegExp("^"+key.replace(":checkout:",":shipping:")+ ":[1-9][0-9]{0,9}$").test(prior.operationKey)))fail();
 if(JSON.stringify(v).length>24000||await hash(JSON.stringify(o))!==expected.orderFingerprint||await hash(JSON.stringify(a))!==expected.addressFingerprint||await hash(JSON.stringify(Object.fromEntries(Object.entries(expected).sort(([a],[b])=>a.localeCompare(b)))))!==p.requestSha256)fail();
 return v as NativeCheckoutPreparation;
}
/** Optional protected native preparation. Dispatch, independent Stripe test proof and browser flow are separate. */
export function createOdooOnlineCheckoutBridge(rpc:OdooOnlineCheckoutRpc,descriptor:OdooOnlineCheckoutDescriptor){
 if(typeof window!=="undefined")fail("SERVER_ONLY");
 const fixed=validateOnlineCheckoutDescriptor(descriptor);
 async function read(model:string,ids:number[],fields:string[]):Promise<Row>{
  const rows=await rpc(model,"read",{ids,fields,context:structuredClone(CONTEXT)});
  if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].id!==ids[0]||fields.some(f=>!Object.hasOwn(rows[0],f)))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return (rows as Row[])[0];
 }
 async function evidence(){
  for(const [module,name,model,id] of [["tngo_merchandise_checkout_online","prepare_test_checkout","ir.actions.server",fixed.actionId],["base","group_system","res.groups",fixed.administratorGroupId]]){
   const rows=await rpc("ir.model.data","search_read",{domain:[["module","=",module],["name","=",name],["model","=",model]],fields:["res_id","model"],limit:2,order:"id asc",context:structuredClone(CONTEXT)});
   if(!Array.isArray(rows)||rows.length!==1||!object(rows[0])||rows[0].res_id!==id||rows[0].model!==model)fail("NATIVE_ONLINE_ACTION_CHANGED");
  }
  const action=await read("ir.actions.server",[fixed.actionId],["model_id","state","group_ids","code","website_published","binding_model_id","write_date"]),model=await read("ir.model",[fixed.modelId],["model"]);
  if(relation(action.model_id)!==fixed.modelId||model.model!=="sale.order"||action.state!=="code"||JSON.stringify(action.group_ids)!==JSON.stringify([fixed.administratorGroupId])||action.website_published!==false||action.binding_model_id!==false||typeof action.code!=="string"||await hash(action.code.trim())!==ONLINE_CHECKOUT_SOURCE_SHA256||typeof action.write_date!=="string"||!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.000Z)?$/.test(action.write_date))fail("NATIVE_ONLINE_ACTION_CHANGED");
  return action.write_date;
 }
 return async(input:NativeCheckoutPreparation):Promise<NativeCheckoutPrepared>=>{
  if(typeof window!=="undefined")fail("SERVER_ONLY");
  const payload=await validateNativeCheckoutPreparation(input),before=await evidence();
  if(await evidence()!==before)fail("NATIVE_ONLINE_ACTION_CHANGED");
  const e=payload.expected;
  const result=await rpc("ir.actions.server","run",{ids:[fixed.actionId],context:{...structuredClone(CONTEXT),active_model:"sale.order",active_id:e.nativeOrderId,active_ids:[e.nativeOrderId],tngo_checkout:payload}});
  if(!exact(result,"operationKey nativeOrderId transactionId prepared mode")||result.operationKey!==e.operationKey||result.nativeOrderId!==e.nativeOrderId||!positive(result.transactionId)||result.prepared!==true||result.mode!=="test")fail("NATIVE_CHECKOUT_PREPARATION_UNVERIFIED");
  return result as NativeCheckoutPrepared;
 };
}
