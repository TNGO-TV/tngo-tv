import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {client,sha} from "./native.mjs";
assert.equal(existsSync(new URL("install-corrected.json",import.meta.url)),false,"Do not replay an installation attempt");
const artifact=JSON.parse(readFileSync(new URL("artifact-calendar-corrected.json",import.meta.url))),name=artifact.module;
const {rpc,identity,receipt,save,finish}=await client("install-corrected");
try{
 receipt.before=await identity();
 receipt.prestate=await rpc("ir.model.data","search_read",{domain:[["module","=",name]],fields:["name","model","res_id"],limit:30,order:"id asc"});assert.deepEqual(receipt.prestate,[]);
 receipt.existingFields=await rpc("ir.model.fields","search_read",{domain:[["model","=","calendar.event"],["name","like","x_tngo_booking"]],fields:["name","ttype","state"],limit:10,order:"id asc"});assert.deepEqual(receipt.existingFields,[]);
 const zip=readFileSync(new URL(artifact.zipFilename,import.meta.url));assert.equal(sha(zip),artifact.zipSha256);receipt.artifactSha256=sha(zip);
 receipt.wizardCreateAttempted=true;save();receipt.wizardIds=await rpc("base.import.module","create",{vals_list:[{module_file:zip.toString("base64"),force:false,with_demo:false}]});assert.ok(Array.isArray(receipt.wizardIds)&&receipt.wizardIds.length===1&&Number.isSafeInteger(receipt.wizardIds[0]));save();
 receipt.dependencies=await rpc("base.import.module","get_dependencies_to_install_names",{ids:receipt.wizardIds});assert.deepEqual(receipt.dependencies,[]);
 await identity();receipt.importAttempted=true;save();receipt.importResult=await rpc("base.import.module","import_module",{ids:receipt.wizardIds});save();
 receipt.created=await rpc("ir.model.data","search_read",{domain:[["module","=",name]],fields:["name","model","res_id"],limit:30,order:"id asc"});
 const id=n=>{const row=receipt.created.find(v=>v.name===n);assert.ok(row&&Number.isSafeInteger(row.res_id));return row.res_id;};
 receipt.actions=await rpc("ir.actions.server","read",{ids:[id("cancel_test_booking"),id("reserve_test_booking"),id("read_private_booking_slots"),id("read_private_booking_event")],fields:["code","model_id","group_ids","binding_model_id","website_published"]});receipt.actions=receipt.actions.map(({code,...row})=>({...row,codeSha256:sha(code.trim())}));
 for(const row of receipt.actions){assert.deepEqual(row.group_ids,[5]);assert.equal(row.binding_model_id,false);assert.equal(row.website_published,false);assert.ok(Object.values(artifact.actionHashes).includes(row.codeSha256));}
 receipt.fixture={typeId:id("fixture_type"),resourceId:id("fixture_resource"),customerId:id("fixture_customer"),slotId:id("fixture_slot")};
 receipt.type=await rpc("appointment.type","read",{ids:[receipt.fixture.typeId],fields:["active","website_id","website_published","appointment_tz","schedule_based_on","resource_ids","staff_user_ids","manage_capacity","has_payment_step","question_ids","reminder_ids","max_bookings","appointment_duration","min_schedule_hours","min_cancellation_hours","max_schedule_days","category","slot_ids"]});
 receipt.resource=await rpc("appointment.resource","read",{ids:[receipt.fixture.resourceId],fields:["active","company_id","capacity","shareable","resource_calendar_id"]});
 receipt.customer=await rpc("res.partner","read",{ids:[receipt.fixture.customerId],fields:["active","company_id","email"]});
 receipt.slot=await rpc("appointment.slot","read",{ids:[receipt.fixture.slotId],fields:["appointment_type_id","weekday","start_hour","end_hour","slot_type"]});
 receipt.module=await rpc("ir.module.module","search_read",{domain:[["name","=",name]],fields:["name","state","latest_version"],limit:2,order:"id asc"});
 receipt.after=await identity();receipt.completed=true;
}catch(e){receipt.failure=e.message;}finally{finish();}
