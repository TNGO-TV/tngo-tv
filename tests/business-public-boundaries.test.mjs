import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
test("Business public DTO explicitly excludes private recipients, source keys and unverified status badges", async () => {
 const source={id:"private-id",slug:"business",name:"Reviewed name",description:"Reviewed introduction",websiteUrl:"https://business.example",officialChannelDisclosure:"From the business",relationshipDisclosure:"Sponsored work identified",
 hero:{image:"/api/v1/business-artwork/business/channel_hero",mobileImage:"/api/v1/business-artwork/business/channel_hero_mobile",alt:"Approved hero",storageKey:"private/source"},
 logo:{card:"/api/v1/business-artwork/business/logo_on_light",alt:"Approved logo"},
 contact:{officialUrl:"https://business.example/contact",recipients:[{id:"management",label:"Management",email:"private@example.test"}]},
 updates:[{title:"New work",description:"A reviewed announcement",url:"https://business.example/news",kind:"News",internalNote:"private"}],verificationStatus:"verified",userExperienceVideoIds:["private-media"],accessToken:"private",actor:"private actor",draft:{description:"private draft"},publicationToken:"private token"};
 const service=await load("lib/server/business-public-profiles.ts",{getPublishedBrandProfile:async(slug,kind)=>{assert.equal(slug,"business");assert.equal(kind,"business");return source;}});
 const profile=await service.getPublishedBusinessProfile("business");
 assert.equal(profile.channelPath,"/businesses/business");assert.equal(profile.name,"Reviewed name");
 assert.doesNotMatch(JSON.stringify(profile),/private|recipients|email|storageKey|accessToken|actor|draft|publicationToken|verificationStatus|userExperienceVideoIds|internalNote/);
 assert.equal(profile.logo.image,source.logo.card);assert.equal(profile.hero.image,source.hero.image);
});
test("unknown and unpublished Business identities have no public projection",async()=>{
 const service=await load("lib/server/business-public-profiles.ts",{getPublishedBrandProfile:async()=>null});
 assert.equal(await service.getPublishedBusinessProfile("missing"),null);
});
test("Business wrapper fixes kind on private save, owner review and public artwork calls",async()=>{
 const calls=[];const deps={};
 for(const name of ["getBrandPublicProfile","saveBrandPublicProfile","reviewBrandPublicProfile","getPublishedBrandArtwork"])deps[name]=async(...args)=>{calls.push([name,args]);return null;};
 const service=await load("lib/server/business-public-profiles.ts",deps),request=new Request("https://tngo.tv");
 await service.getBusinessPublicProfile("scoped");
 await service.saveBusinessPublicProfile("scoped","actor",request,{expectedVersion:0,kind:"manufacturer"},"brand_editor");
 await service.reviewBusinessPublicProfile("scoped","owner",request,{expectedVersion:1,action:"publish",kind:"manufacturer"});
 await service.getPublishedBusinessArtwork("scoped","logo_on_light");
 assert.equal(calls.length,4);for(const [,args]of calls)assert.equal(args.at(-1),"business");
});

test("Business HTTP routes enforce scoped editor and same-origin owner checks before reading or writing", async () => {
 const context = { params: Promise.resolve({ slug: "business" }) };
 const checks = [], writes = [];
 const deps = {
  requireBrandChannel: async (...args) => { checks.push(args); return { channel: { id: "business-id", role: "brand_editor" }, principal: { actor: "editor@example.test" } }; },
  requireStudioOwner: async (...args) => { checks.push(args); return { actor: "owner@example.test" }; },
  readBoundedJson: async request => request.json(),
  brandStudioError: reason => Response.json({ error: reason.message }, { status: 409 }),
  getBusinessPublicProfile: async id => { assert.equal(id, "business-id"); return { version: 1 }; },
  saveBusinessPublicProfile: async (...args) => { writes.push(args); return { version: 2 }; },
  reviewBusinessPublicProfile: async (...args) => { writes.push(args); return { version: 3 }; },
 };
 const editor = await load("app/api/brand-studio/channels/[slug]/business-profile/route.ts", deps);
 const owner = await load("app/api/studio/business-public-profiles/[slug]/route.ts", deps);
 assert.equal((await editor.GET(new Request("https://tngo.tv"), context)).headers.get("cache-control"), "private, no-store");
 const post = () => new Request("https://tngo.tv", { method: "POST", body: JSON.stringify({ expectedVersion: 1, kind: "manufacturer" }) });
 assert.equal((await editor.POST(post(), context)).status, 200);
 assert.equal(checks[1][2], "brand_editor"); assert.deepEqual(checks[1][3], { sameOrigin: true });
 assert.equal(writes[0][0], "business-id"); assert.equal(writes[0][1], "editor@example.test"); assert.equal(writes[0][4], "brand_editor");
 assert.equal((await owner.POST(post(), context)).status, 200);
 assert.deepEqual(checks[2][1], { sameOrigin: true }); assert.equal(writes[1][1], "owner@example.test");
 for (const [file, fn, guard] of [
  ["app/api/brand-studio/channels/[slug]/business-profile/route.ts", "GET", "requireBrandChannel"],
  ["app/api/brand-studio/channels/[slug]/business-profile/route.ts", "POST", "requireBrandChannel"],
  ["app/api/studio/business-public-profiles/[slug]/route.ts", "POST", "requireStudioOwner"],
 ]) {
  const before = writes.length;
  const route = await load(file, { ...deps, [guard]: async () => ({ response: new Response(null, { status: 403 }) }), getBusinessPublicProfile: async () => assert.fail("denied read reached service") });
  assert.equal((await route[fn](post(), context)).status, 403); assert.equal(writes.length, before);
 }
});
test("Business artwork serves only projected exact approved bytes and keeps storage keys private", async () => {
 const sha256=await(await load("lib/server/crypto.ts")).sha256Hex(new Uint8Array([1,2,3]));
 let asset = { storageKey: "private/approved", byteSize: 3, mimeType: "image/png",channelId:"fixture-channel",sha256 }, getCount = 0;
 const route = await load("app/api/v1/business-artwork/[slug]/[slot]/route.ts", {
  ...await load("lib/server/retained-image.ts",await load("lib/server/crypto.ts")),
  getPublishedBusinessArtwork: async (slug, slot) => { assert.equal(slug, "business"); assert.equal(slot, "channel_hero"); return asset; },
  getMediaBucket: () => ({ get: async key => { getCount++; assert.equal(key, "private/approved"); return { size: 3, arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer,customMetadata:{organization:"org_tngo",channel:"fixture-channel",slot:"channel_hero",sha256}, httpEtag: "approved" }; } }),
 });
 const context = { params: Promise.resolve({ slug: "business", slot: "channel_hero" }) }, request = new Request("https://tngo.tv");
 const response = await route.GET(request, context);
 assert.equal(response.status, 200); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);
 assert.equal(response.headers.get("cache-control"), "no-store"); assert.equal(response.headers.get("x-content-type-options"), "nosniff");
 assert.doesNotMatch(JSON.stringify([...response.headers]), /private\/approved/);
 asset = { ...asset, byteSize: 4 }; assert.equal((await route.GET(request, context)).status, 503);
 asset = { ...asset, mimeType: "image/svg+xml" }; assert.equal((await route.GET(request, context)).status, 404);
 asset = null; assert.equal((await route.GET(request, context)).status, 404); assert.equal(getCount, 2);
});
