import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {load} from "./helpers/studios-fixture.mjs";
const deps={...await load("lib/domain/commerce-policy.ts"),...await load("lib/server/crypto.ts")};
for(const file of ["lib/domain/booking-operations.ts","lib/server/odoo-online-booking-reservation.ts","lib/server/odoo-online-booking-cancellation.ts",
 "lib/domain/booking-mappings.ts","lib/server/odoo-booking-json2.ts","lib/server/odoo-booking-mapping-verifier.ts"])Object.assign(deps,await load(file,deps));
const code=name=>fs.readFileSync("integrations/odoo/online/tngo_booking_operations_online/actions/"+name+"_booking.xml","utf8").match(/<!\[CDATA\[([\s\S]*?)\]\]>/)[1].trim();
function fixture(){
 const mapping={schemaVersion:1,organizationId:"org_tngo",companyId:1,websiteId:1,appointmentTypeId:31,customerPartnerId:41,
  customerAccountUserId:"clerk:user_mapping",instructorChannelId:"instructor_mapping",scheduleBasedOn:"users",assignmentId:21,mappingRevision:1};
 const rows=new Map([
  ["website:1",{id:1,company_id:[1,"TNGo"]}],
  ["appointment.type:31",{id:31,active:true,website_id:[1,"TNGo"],website_published:true,schedule_based_on:"users",staff_user_ids:[21],resource_ids:[],
   manage_capacity:false,has_payment_step:false,question_ids:[],max_bookings:0,appointment_duration:1,min_schedule_hours:1,max_schedule_days:30,write_date:"2026-10-08 12:00:00"}],
  ["res.users:21",{id:21,active:true,company_id:[1,"TNGo"]}],
  ["res.partner:41",{id:41,active:true,company_id:false}],
  ["ir.model:91",{id:91,model:"calendar.event"}],["ir.model:92",{id:92,model:"appointment.type"}],
  ["ir.actions.server:801",{id:801,model_id:[91,"Event"],state:"code",group_ids:[5],code:code("cancel"),website_published:false,binding_model_id:false,write_date:"2026-10-08 12:00:00"}],
  ["ir.actions.server:802",{id:802,model_id:[92,"Offering"],state:"code",group_ids:[5],code:code("reserve"),website_published:false,binding_model_id:false,write_date:"2026-10-08 12:00:00"}],
 ]);
 const f={mapping,rows,calls:[],onCall:null,keyReads:0};
 const fetch=async(url,options)=>{
  assert.equal(new URL(url).origin,"https://tngo-tv.odoo.com");assert.equal(options.headers.authorization,"Bearer synthetic-read-only-mapping-key");
  const parts=new URL(url).pathname.split("/"),model=parts.at(-2),method=parts.at(-1),args=JSON.parse(options.body);
  assert.ok(["read","search_read"].includes(method),"Verifier must never invoke a native action");f.calls.push({model,method,args});
  await f.onCall?.({model,method,args});let found;
  if(model==="ir.model.data"){
   const moduleName=args.domain[0][2],name=args.domain[1][2],target=args.domain[2][2];
   const id=moduleName==="base"?5:moduleName==="appointment"?92:moduleName==="calendar"?91:name==="reserve_test_booking"?802:801;
   found=[{id,res_id:id,model:target}];
  }else found=args.ids.map(id=>rows.get(model+":"+id)).filter(Boolean);
  return new Response(JSON.stringify(found.map(row=>Object.fromEntries(["id",...args.fields].map(k=>[k,structuredClone(row[k])])))),{status:200,headers:{"content-type":"application/json"}});
 };
 f.verifier=deps.createOdooBookingMappingVerifier({getApiKey:async()=>{f.keyReads++;return "synthetic-read-only-mapping-key";},fetch,
  reservation:{actionId:802,modelId:92,administratorGroupId:5},cancellation:{actionId:801,modelId:91,administratorGroupId:5},
  now:()=>Date.parse("2026-10-08T12:05:00.000Z")});
 return f;
}
test("closed native reads verify exact reviewed mapping, policy and both pinned actions",async()=>{
 const f=fixture(),proof=await f.verifier.verify(f.mapping);
 assert.equal(proof.reserveSupported,true);assert.equal(proof.cancelSupported,true);assert.equal(proof.mappingSha256,await deps.bookingMappingSha256(f.mapping));
 assert.equal(proof.policy.durationMinutes,60);assert.match(proof.nativeSourceSha256,/^[a-f0-9]{64}$/);
 assert.equal(f.calls.filter(c=>c.model==="website").length,2);
 assert.ok(!JSON.stringify(proof).includes("synthetic-read-only-mapping-key"));
 assert.ok(!Object.hasOwn(proof,"code"));assert.ok(!Object.hasOwn(proof,"customerPartnerId"));
});
test("actual unsupported native policies disable reservation without inventing prices or form answers",async t=>{
 for(const [field,value] of [["has_payment_step",true],["question_ids",[3]],["max_bookings",1],["staff_user_ids",[21,22]],["website_published",false],["active",false]])await t.test(field,async()=>{
  const f=fixture();f.rows.get("appointment.type:31")[field]=value;
  const proof=await f.verifier.verify(f.mapping);assert.equal(proof.reserveSupported,false);
  assert.equal(proof.cancelSupported,field!=="active");
 });
});
test("wrong native company/customer/assignment and corrupted descriptor never verify",async t=>{
 for(const [model,field,value] of [["website:1","company_id",[2,"Foreign"]],["res.partner:41","company_id",[2,"Foreign"]],
  ["res.partner:41","active",false],["res.users:21","company_id",[2,"Foreign"]],["appointment.type:31","staff_user_ids",[22]],
  ["ir.actions.server:802","code","forbidden altered source"],["ir.actions.server:801","website_published",true],
  ["ir.actions.server:802","group_ids",[5,6]]])await t.test(model+" "+field,async()=>{
  const f=fixture();f.rows.get(model)[field]=value;await assert.rejects(f.verifier.verify(f.mapping));assert.ok(f.calls.every(c=>c.method!=="run"));
 });
});
test("native policy or action changes between reads reject the complete evidence",async t=>{
 for(const target of ["appointment.type:31","ir.actions.server:802"])await t.test(target,async()=>{
  const f=fixture();let reads=0;f.onCall=({model})=>{if(model==="website"&&++reads===2)f.rows.get(target).write_date="2026-10-08 12:00:01";};
  await assert.rejects(f.verifier.verify(f.mapping),e=>e.code==="NATIVE_BOOKING_MAPPING_UNVERIFIED");
 });
});
test("resource policy uses exact native capacity/shareability and rejects duplicate assignments",async()=>{
 const f=fixture();f.mapping.scheduleBasedOn="resources";f.mapping.assignmentId=61;
 Object.assign(f.rows.get("appointment.type:31"),{schedule_based_on:"resources",staff_user_ids:[],resource_ids:[61],manage_capacity:true});
 f.rows.set("appointment.resource:61",{id:61,active:true,company_id:[1,"TNGo"],capacity:8,shareable:true});
 const proof=await f.verifier.verify(f.mapping);assert.equal(proof.policy.assignmentCapacity,8);assert.equal(proof.policy.shareable,true);
 f.rows.get("appointment.type:31").resource_ids=[61,61];await assert.rejects(f.verifier.verify(f.mapping));
});
