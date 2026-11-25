import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
test("Creator public DTO explicitly excludes private recipients, source keys and unverified status badges", async () => {
 const source={id:"private-id",slug:"creator",name:"Reviewed name",description:"Reviewed introduction",websiteUrl:"https://creator.example",officialChannelDisclosure:"From the creator",relationshipDisclosure:"Sponsored work identified",
 hero:{image:"/api/v1/creator-artwork/creator/channel_hero",mobileImage:"/api/v1/creator-artwork/creator/channel_hero_mobile",alt:"Approved hero",storageKey:"private/source"},
 logo:{card:"/api/v1/creator-artwork/creator/logo_on_light",alt:"Approved logo"},
 contact:{officialUrl:"https://creator.example/contact",recipients:[{id:"management",label:"Management",email:"private@example.test"}]},
 updates:[{title:"New work",description:"A reviewed announcement",url:"https://creator.example/news",kind:"News",internalNote:"private"}],verificationStatus:"verified",userExperienceVideoIds:["private-media"],accessToken:"private",actor:"private actor",draft:{description:"private draft"},publicationToken:"private token"};
 const service=await load("lib/server/creator-public-profiles.ts",{getPublishedBrandProfile:async(slug,kind)=>{assert.equal(slug,"creator");assert.equal(kind,"creator");return source;}});
 const profile=await service.getPublishedCreatorProfile("creator");
 assert.equal(profile.channelPath,"/creators/creator");assert.equal(profile.name,"Reviewed name");
 assert.doesNotMatch(JSON.stringify(profile),/private|recipients|email|storageKey|accessToken|actor|draft|publicationToken|verificationStatus|userExperienceVideoIds|internalNote/);
 assert.equal(profile.logo.image,source.logo.card);assert.equal(profile.hero.image,source.hero.image);
});
test("unknown and unpublished Creator identities have no public projection",async()=>{
 const service=await load("lib/server/creator-public-profiles.ts",{getPublishedBrandProfile:async()=>null});
 assert.equal(await service.getPublishedCreatorProfile("missing"),null);
});
test("Creator wrapper fixes kind on private save, owner review and public artwork calls",async()=>{
 const calls=[];const deps={};
 for(const name of ["getBrandPublicProfile","saveBrandPublicProfile","reviewBrandPublicProfile","getPublishedBrandArtwork"])deps[name]=async(...args)=>{calls.push([name,args]);return null;};
 const service=await load("lib/server/creator-public-profiles.ts",deps),request=new Request("https://tngo.tv");
 await service.getCreatorPublicProfile("scoped");
 await service.saveCreatorPublicProfile("scoped","actor",request,{expectedVersion:0,kind:"manufacturer"},"brand_editor");
 await service.reviewCreatorPublicProfile("scoped","owner",request,{expectedVersion:1,action:"publish",kind:"manufacturer"});
 await service.getPublishedCreatorArtwork("scoped","logo_on_light");
 assert.equal(calls.length,4);for(const [,args]of calls)assert.equal(args.at(-1),"creator");
});

test("Creator HTTP routes enforce scoped editor and same-origin owner checks before reading or writing", async () => {
 const context = { params: Promise.resolve({ slug: "creator" }) };
 const checks = [], writes = [];
 const deps = {
  requireBrandChannel: async (...args) => { checks.push(args); return { channel: { id: "creator-id", role: "brand_editor" }, principal: { actor: "editor@example.test" } }; },
  requireStudioOwner: async (...args) => { checks.push(args); return { actor: "owner@example.test" }; },
  readBoundedJson: async request => request.json(),
  brandStudioError: reason => Response.json({ error: reason.message }, { status: 409 }),
  getCreatorPublicProfile: async id => { assert.equal(id, "creator-id"); return { version: 1 }; },
  saveCreatorPublicProfile: async (...args) => { writes.push(args); return { version: 2 }; },
  reviewCreatorPublicProfile: async (...args) => { writes.push(args); return { version: 3 }; },
 };
 const editor = await load("app/api/brand-studio/channels/[slug]/creator-profile/route.ts", deps);
 const owner = await load("app/api/studio/creator-public-profiles/[slug]/route.ts", deps);
 assert.equal((await editor.GET(new Request("https://tngo.tv"), context)).headers.get("cache-control"), "private, no-store");
 const post = () => new Request("https://tngo.tv", { method: "POST", body: JSON.stringify({ expectedVersion: 1, kind: "manufacturer" }) });
 assert.equal((await editor.POST(post(), context)).status, 200);
 assert.equal(checks[1][2], "brand_editor"); assert.deepEqual(checks[1][3], { sameOrigin: true });
 assert.equal(writes[0][0], "creator-id"); assert.equal(writes[0][1], "editor@example.test"); assert.equal(writes[0][4], "brand_editor");
 assert.equal((await owner.POST(post(), context)).status, 200);
 assert.deepEqual(checks[2][1], { sameOrigin: true }); assert.equal(writes[1][1], "owner@example.test");
 for (const [file, fn, guard] of [
  ["app/api/brand-studio/channels/[slug]/creator-profile/route.ts", "GET", "requireBrandChannel"],
  ["app/api/brand-studio/channels/[slug]/creator-profile/route.ts", "POST", "requireBrandChannel"],
  ["app/api/studio/creator-public-profiles/[slug]/route.ts", "POST", "requireStudioOwner"],
 ]) {
  const before = writes.length;
  const route = await load(file, { ...deps, [guard]: async () => ({ response: new Response(null, { status: 403 }) }), getCreatorPublicProfile: async () => assert.fail("denied read reached service") });
  assert.equal((await route[fn](post(), context)).status, 403); assert.equal(writes.length, before);
 }
});
test("Creator artwork serves only projected exact approved bytes and keeps storage keys private", async () => {
 const sha256=await(await load("lib/server/crypto.ts")).sha256Hex(new Uint8Array([1,2,3]));
 let asset = { storageKey: "private/approved", byteSize: 3, mimeType: "image/png",channelId:"fixture-channel",sha256 }, getCount = 0;
 const route = await load("app/api/v1/creator-artwork/[slug]/[slot]/route.ts", {
  ...await load("lib/server/retained-image.ts",await load("lib/server/crypto.ts")),
  getPublishedCreatorArtwork: async (slug, slot) => { assert.equal(slug, "creator"); assert.equal(slot, "channel_hero"); return asset; },
  getMediaBucket: () => ({ get: async key => { getCount++; assert.equal(key, "private/approved"); return { size: 3, arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer,customMetadata:{organization:"org_tngo",channel:"fixture-channel",slot:"channel_hero",sha256}, httpEtag: "approved" }; } }),
 });
 const context = { params: Promise.resolve({ slug: "creator", slot: "channel_hero" }) }, request = new Request("https://tngo.tv");
 const response = await route.GET(request, context);
 assert.equal(response.status, 200); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1, 2, 3]);
 assert.equal(response.headers.get("cache-control"), "no-store"); assert.equal(response.headers.get("x-content-type-options"), "nosniff");
 assert.doesNotMatch(JSON.stringify([...response.headers]), /private\/approved/);
 asset = { ...asset, byteSize: 4 }; assert.equal((await route.GET(request, context)).status, 503);
 asset = { ...asset, mimeType: "image/svg+xml" }; assert.equal((await route.GET(request, context)).status, 404);
 asset = null; assert.equal((await route.GET(request, context)).status, 404); assert.equal(getCount, 2);
});
