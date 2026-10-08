import assert from "node:assert/strict";
import test from "node:test";
import {studiosFixture} from "./helpers/studios-fixture.mjs";
const context={params:Promise.resolve({messageId:"partner_house_origin_v11"})};
const request=(method,body,key="partner-review-create")=>new Request("http://fixture.test/api/studio/partner-messages",{method,headers:{origin:"http://fixture.test","content-type":"application/json","idempotency-key":key},body:JSON.stringify(body)});
for(const status of ["active","scheduled"]) for(const confirmation of [undefined,false,"true"]) test("public "+status+" requires a literal reviewed release, value "+confirmation,async t=>{
 const f=await studiosFixture();t.after(f.close);
 const input={...f.deps.housePartnerMessages[0],status,startsAt:status==="scheduled"?"2099-01-01T00:00:00.000Z":null,publicationConfirmed:confirmation};
 for(const method of ["POST","PATCH"]){
  const response=await (method==="POST"?f.routes.partners:f.routes.partner)[method](request(method,{...input,version:1}),context);
  assert.equal(response.status,400);assert.equal((await response.json()).error,"PUBLICATION_REVIEW_REQUIRED");
 }
 assert.equal(f.raw.prepare("SELECT count(*) n FROM partner_messages").get().n,3);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_type='partner_message'").get().n,0);
});
test("reviewed create pins the exact validated content and retry never duplicates review evidence",async t=>{
 const f=await studiosFixture();t.after(f.close);
 const input={...f.deps.housePartnerMessages[0],internalName:"Reviewed sponsor",partnerName:"Sponsor",disclosureLabel:"partner_message",headline:"Exact reviewed title",publicationConfirmed:true};
 const created=await f.routes.partners.POST(request("POST",input));assert.equal(created.status,201);
 const body=await created.json(),id=body.message.id;
 const event=f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_id=?").get(id);
 const review=JSON.parse(event.payload_json).publicationReview;
 assert.deepEqual(review,{version:1,contentSha256:await f.deps.sha256Hex(JSON.stringify(f.deps.validatePartnerMessageInput(input).value)),rightsConfirmed:true,disclosureConfirmed:true});
 const replay=await f.routes.partners.POST(request("POST",input));assert.equal(replay.status,200);
 assert.equal(f.raw.prepare("SELECT count(*) n FROM audit_events WHERE entity_id=?").get(id).n,1);
 const conflict=await f.routes.partners.POST(request("POST",{...input,headline:"Not the reviewed retry"}));assert.equal(conflict.status,409);
});
test("reviewed update binds its new version; pause and archive need no release confirmation",async t=>{
 const f=await studiosFixture();t.after(f.close);
 let response=await f.routes.partner.PATCH(request("PATCH",{version:1,headline:"Reviewed replacement",publicationConfirmed:true}),context);assert.equal(response.status,200);
 const audit=f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_type='partner_message'").get();
 assert.equal(JSON.parse(audit.payload_json).publicationReview.version,2);
 response=await f.routes.partner.PATCH(request("PATCH",{version:2,status:"paused"}),context);assert.equal(response.status,200);
 response=await f.routes.partner.PATCH(request("PATCH",{version:3,status:"active"}),context);assert.equal(response.status,400);
 response=await f.routes.partner.PATCH(request("PATCH",{version:3,status:"archived"}),context);assert.equal(response.status,200);
 assert.equal(f.raw.prepare("SELECT status FROM partner_messages WHERE id=?").get("partner_house_origin_v11").status,"archived");
});
test("review confirmation does not grant owner authority or publish drafts",async t=>{
 const f=await studiosFixture();t.after(f.close);
 const input={...f.deps.housePartnerMessages[0],status:"draft",publicationConfirmed:true};
 let response=await f.routes.partners.POST(request("POST",input));assert.equal(response.status,201);
 const {message}=await response.json();assert.equal(message.status,"draft");
 const review=JSON.parse(f.raw.prepare("SELECT payload_json FROM audit_events WHERE entity_id=?").get(message.id).payload_json).publicationReview;assert.equal(review,null);
 f.auth.role="brand_editor";response=await f.routes.partner.PATCH(request("PATCH",{version:1,publicationConfirmed:true}),context);assert.equal(response.status,403);
});
