import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {fixture,digest} from "./support/media-original-fixture.mjs";
async function setup(){
 const f=await fixture(),objects=new Map();let writes=0,lost=false,fault=null;
 const bucket={put:async(key,bytes,options)=>{writes++;assert.deepEqual(options.onlyIf,{etagDoesNotMatch:"*"});if(!objects.has(key))objects.set(key,{bytes:Buffer.from(bytes),metadata:{...options.customMetadata}});if(lost)throw Error("lost write reply");},get:async key=>{
  const object=objects.get(key);if(!object||fault==="missing")return null;
  const bytes=Buffer.from(object.bytes);if(fault==="corrupt")bytes[0]^=1;
  return {size:bytes.length,etag:"fixture-etag",customMetadata:fault==="foreign"?{...object.metadata,organization:"org_other"}:object.metadata,arrayBuffer:async()=>Uint8Array.from(bytes).buffer};}};
 const apiError=(code,message,status=400)=>Response.json({code,message},{status});
 const image=await f.load("lib/server/retained-image.ts",{sha256Hex:digest});
 const deps={...image,getD1:()=>f.db,getMediaBucket:()=>bucket,sha256Hex:digest,apiError,requestId:()=>crypto.randomUUID(),requireStudioOwner:async()=>({organizationId:"org_tngo",actor:"owner@example.com"})};
 const route=await f.load("app/api/studio/partner-assets/route.ts",deps),reader=await f.load("app/api/studio/partner-assets/[assetId]/route.ts",deps);
 const publicReader=await f.load("app/api/v1/partners/assets/[assetId]/route.ts",deps);
 let bytes=Buffer.alloc(45);Buffer.from([137,80,78,71,13,10,26,10]).copy(bytes);bytes.writeUInt32BE(13,8);bytes.write("IHDR",12);bytes.writeUInt32BE(1920,16);bytes.writeUInt32BE(1080,20);bytes[24]=8;bytes[25]=6;bytes.write("IEND",37);if(process.env.TNGO_RETAINED_IMAGE_FIXTURE)bytes=readFileSync(process.env.TNGO_RETAINED_IMAGE_FIXTURE);
 const request=()=>{const form=new FormData();form.set("file",new File([bytes],"banner.png",{type:"image/png"}));return new Request("https://tngo.tv/api/studio/partner-assets",{method:"POST",body:form});};
 return {...f,objects,route,reader,publicReader,request,bytes,fault:value=>{fault=value;},loseReply:()=>{lost=true;},writes:()=>writes};
}
for(const fault of ["missing","corrupt","foreign"])
test("partner upload refuses unverified stored image: "+fault,async()=>{
 const f=await setup();try{f.fault(fault);const response=await f.route.POST(f.request());assert.equal(response.status,409);assert.equal(f.raw.prepare("SELECT count(*) n FROM media_assets").get().n,0);}finally{f.raw.close();}
});
test("partner lost reply and duplicate upload retain one exact object; replay and delivery reject corrupted custody",async()=>{
 const f=await setup();try{
  f.loseReply();const response=await f.route.POST(f.request());assert.equal(response.status,201);
  const body=await response.json(),ctx={params:Promise.resolve({assetId:body.asset.id})},req=new Request("https://tngo.tv/artwork");
  assert.equal((await f.route.POST(f.request())).status,200);assert.equal(f.objects.size,1);
  assert.deepEqual(Buffer.from(await (await f.reader.GET(req,ctx)).arrayBuffer()),f.bytes);
  assert.equal((await f.publicReader.GET(req,ctx)).status,404,"upload alone grants no public placement");
  for(const fault of ["corrupt","foreign","missing"]){f.fault(fault);assert.equal((await f.route.POST(f.request())).status,409);assert.equal((await f.reader.GET(req,ctx)).status,404);}
  assert.equal(f.raw.prepare("SELECT count(*) n FROM media_assets").get().n,1);
 }finally{f.raw.close();}
});
