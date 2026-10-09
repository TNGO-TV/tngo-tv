import {client} from "./native.mjs";
const {rpc,identity,receipt,finish}=await client("metadata-complete");
try{
 receipt.before=await identity();
 receipt.xmlids=await rpc("ir.model.data","search_read",{domain:[["module","in",["appointment","calendar","base"]],["name","in",["model_appointment_type","model_calendar_event","model_appointment_resource","model_appointment_slot","group_system"]]],fields:["module","name","model","res_id"],limit:20,order:"id asc"});
 receipt.modules=await rpc("ir.module.module","search_read",{domain:["|",["name","in",["appointment","website"]],["name","like","tngo_booking"]],fields:["name","state"],limit:30,order:"id asc"});
 receipt.existingFields=await rpc("ir.model.fields","search_read",{domain:[["model","=","calendar.event"],["name","like","x_tngo_booking"]],fields:["name","ttype","state"],limit:10,order:"id asc"});
 const fields={"appointment.type":["name","active","website_id","website_published","appointment_tz","schedule_based_on","resource_ids","staff_user_ids","manage_capacity","has_payment_step","question_ids","max_bookings","appointment_duration","min_schedule_hours","min_cancellation_hours","max_schedule_days","category","slot_ids","allow_guests","reminder_ids"],"appointment.resource":["name","active","company_id","capacity","shareable","resource_calendar_id","user_id"],"appointment.slot":["appointment_type_id","weekday","start_hour","end_hour","allday","start_datetime","end_datetime","slot_type"],"res.partner":["name","active","company_id","email","type","is_company"]};
 receipt.fields={};receipt.defaults={};
 for(const [model,names] of Object.entries(fields)){receipt.fields[model]=await rpc(model,"fields_get",{allfields:names,attributes:["type","required","readonly","relation","selection","help"]});receipt.defaults[model]=await rpc(model,"default_get",{fields:Object.keys(receipt.fields[model])});}
 receipt.syntheticCounts={};for(const model of ["appointment.type","appointment.resource","res.partner"])receipt.syntheticCounts[model]=await rpc(model,"search_count",{domain:[["name","=","TNGo private booking acceptance 20261009"]]});
 receipt.after=await identity();receipt.completed=true;
}catch(e){receipt.failure=e.message;}finally{finish();}
