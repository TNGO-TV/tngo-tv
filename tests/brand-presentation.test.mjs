import assert from "node:assert/strict";
import test from "node:test";
import {load,studiosFixture} from "./helpers/studios-fixture.mjs";
const domain=await load("lib/domain/brand-presentation.ts");
test("only exact media shapes and non-demo titles reach public presentation",()=>{
 for(const [w,h,shape] of [[1920,1080,"film"],[1080,1920,"story"],[1080,1350,"flare"]])assert.equal(domain.exactMediaShape(w,h,shape),true);
 for(const [w,h,shape] of [[676,1280,"story"],[1080,1080,"flare"],[0,0,"film"],[NaN,1080,"film"]])assert.equal(domain.exactMediaShape(w,h,shape),false);
 for(const text of ["TNGO Test","Demo","Example asset","Sample","fixture title","placeholder"])assert.equal(domain.realBrandText(text),"");
 assert.equal(domain.realBrandText("  Carbon Hunter  "),"Carbon Hunter");
});
test("presentation intersects publication authority with owned, ready metadata",async()=>{
 const item=id=>({id,title:"Carbon Hunter",showOnChannel:true,shortForm:false,playbackStatus:"ready",watchPagePath:"/watch/"+id,playbackEndpoint:"/play/"+id});
 const metadata=[{id:"approved",playbackId:"valid",width:1920,height:1080,durationMs:180000,version:"1"},{id:"wrong-shape",playbackId:"bad",width:1080,height:1080},{id:"hidden",width:1920,height:1080},{id:"demo",width:1920,height:1080}];
 const deps={...domain,officialMedia:async()=>Response.json({items:[item("approved"),item("wrong-shape"),{...item("hidden"),showOnChannel:false},{...item("demo"),title:"TNGO Test"},item("missing")]}),
 getD1:()=>({prepare:sql=>{assert.match(sql,/mux_asset_id=a.provider_asset_id/);assert.match(sql,/dims.provider_asset_id=a.provider_asset_id/);return{bind:()=>({all:async()=>({results:metadata})})};}})};
 const {getBrandMedia}=await load("lib/server/brand-presentation.ts",deps);
 const result=await getBrandMedia("hardy-rifles");
 assert.deepEqual(result.tiles.map(x=>x.id),["approved"]);assert.equal(result.stills[0].time,1);
 assert.match(result.tiles[0].srcSet,/2560w/);
});
test("thumbnail route rejects withdrawn/stale assets and missing signing configuration",async()=>{
 let still=null;
 const {GET}=await load("app/api/v1/brand-still/[slug]/route.ts",{...domain,resolveBrandStill:async()=>still,muxSigningKey:()=>null});
 const get=query=>GET(new Request("https://tngo.local/api/v1/brand-still/hardy-rifles"+query),{params:Promise.resolve({slug:"hardy-rifles"})});
 assert.equal((await get("?width=123")).status,400);
 assert.equal((await get("")).status,404);
 still={version:"current"};
 assert.equal((await get("?v=old")).status,404);
 const unavailable=await get("?v=current");assert.equal(unavailable.status,503);assert.equal(unavailable.headers.get("cache-control"),"no-store");
});
test("edge cache changes on publication withdrawal and never shares account/RSC HTML",async()=>{
 const {withBrandPageCache,isCacheableBrandRequest}=await load("worker/brand-page-cache.ts");
 const request=new Request("https://tngo.local/brands",{headers:{accept:"text/html"}});
 for(const headers of [{cookie:"session=x"},{authorization:"Bearer x"},{rsc:"1"},{"next-router-state-tree":"x"}])assert.equal(Boolean(isCacheableBrandRequest(new Request(request,{headers:{accept:"text/html",...headers}}))),false);
 let revision="published",renders=0;const entries=new Map(),pending=[];
 const db={prepare:sql=>sql,batch:async()=>[{success:true,results:[{revision}]}]};
 const cache={match:async key=>entries.get(key.url)?.clone(),put:async(key,value)=>{entries.set(key.url,value);}};
 const render=async()=>new Response("render "+ ++renders,{headers:{"content-type":"text/html"}});
 const run=async()=>{const response=await withBrandPageCache(request,db,cache,"build",render,p=>pending.push(p));await Promise.all(pending);assert.equal(response.headers.get("cache-control"),"public, max-age=0, must-revalidate");return response.text();};
 assert.equal(await run(),"render 1");assert.equal(await run(),"render 1");
 revision="withdrawn";assert.equal(await run(),"render 2");
 await withBrandPageCache(new Request(request,{headers:{accept:"text/html",cookie:"account"}}),db,cache,"build",render,()=>{});assert.equal(renders,3);
 const personalized=await withBrandPageCache(new Request("https://tngo.local/brands/hardy-rifles",{headers:{accept:"text/html"}}),db,cache,"build",async()=>new Response("personal",{headers:{"content-type":"text/html","set-cookie":"session=x"}}),()=>{throw Error("must not cache");});
 assert.equal(await personalized.text(),"personal");
});
test("revision queries execute against migrated schema and include withdrawal state",async()=>{
 const f=await studiosFixture();
 try{
 const {brandPublicationRevision}=await load("worker/brand-page-cache.ts");
 const db={prepare:sql=>sql,batch:async queries=>queries.map(sql=>({success:true,results:f.raw.prepare(sql).all()}))};
 const before=await brandPublicationRevision(db);
 f.raw.prepare("UPDATE channels SET publishing_status='draft' WHERE slug='pof-usa'").run();
 assert.notEqual(await brandPublicationRevision(db),before);
 const after=await brandPublicationRevision(db);
 f.raw.prepare("UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id=(SELECT id FROM channels WHERE slug='pof-usa')").run();
 assert.notEqual(await brandPublicationRevision(db),after);
 }finally{f.close();}
});
test("follow preferences require authentication, same origin, and isolate accounts",async()=>{
 const f=await studiosFixture();let user=null;
 try{
 const {GET,PUT,DELETE}=await f.route("app/api/account/brands/[slug]/follow/route.ts",{getCustomerContext:()=>user?{user}:null});
 const context={params:Promise.resolve({slug:"pof-usa"})};
 const request=method=>new Request("https://tngo.local/api/account/brands/pof-usa/follow",{method,headers:{origin:"https://tngo.local"}});
 assert.equal((await GET(request("GET"),context)).status,401);
 user={accountUserId:"clerk:user_a"};
 assert.equal((await PUT(new Request(request("PUT"),{headers:{origin:"https://evil.invalid"}}),context)).status,403);
 assert.deepEqual(await (await PUT(request("PUT"),context)).json(),{following:true});
 assert.deepEqual(await (await PUT(request("PUT"),context)).json(),{following:true});
 user={accountUserId:"clerk:user_b"};
 assert.deepEqual(await (await GET(request("GET"),context)).json(),{following:false});
 await DELETE(request("DELETE"),context);
 user={accountUserId:"clerk:user_a"};
 assert.deepEqual(await (await GET(request("GET"),context)).json(),{following:true});
 assert.deepEqual(await (await DELETE(request("DELETE"),context)).json(),{following:false});
 }finally{f.close();}
});

test("Flare derivatives keep the whole source and recheck takedowns before reading bytes",async()=>{
 let live=true,reads=0,transform,output;
 const {GET}=await load("app/api/v1/channels/[slug]/flares/[flareId]/image/route.ts",{
 ...domain,flareImage:async()=>live?{imageKey:"approved"}:null,
 getMediaBucket:()=>({get:async()=>{reads++;return{body:new ReadableStream(),httpMetadata:{contentType:"image/jpeg"}};}}),
 env:{IMAGES:{input:()=>({transform:options=>{transform=options;return{output:async options=>{output=options;return{response:()=>new Response("image")};}};}})}},
 });
 const request=new Request("https://tngo.local/image?w=640"),context={params:Promise.resolve({slug:"pof-usa",flareId:"flare_"+"a".repeat(32)})};
 const image=await GET(request,context);
 assert.equal(image.status,200);assert.equal(image.headers.get("content-type"),"image/webp");
 assert.deepEqual(transform,{width:640,fit:"scale-down"});assert.equal(output.format,"image/webp");
 live=false;assert.equal((await GET(request,context)).status,404);assert.equal(reads,1);
});
