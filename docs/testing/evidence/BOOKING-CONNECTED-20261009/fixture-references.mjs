import {client} from "./native.mjs";
const {rpc,identity,receipt,finish}=await client("fixture-references");try{
receipt.before=await identity();receipt.refs=await rpc("ir.model.data","search_read",{domain:[["module","in",["base","website"]],["name","in",["main_company","default_website"]]],fields:["module","name","model","res_id"],limit:5,order:"id asc"});
receipt.company=await rpc("res.company","read",{ids:[1],fields:["resource_calendar_id"]});const id=receipt.company[0].resource_calendar_id[0];receipt.calendar=await rpc("resource.calendar","read",{ids:[id],fields:["company_id","tz","attendance_ids"]});receipt.attendances=await rpc("resource.calendar.attendance","read",{ids:receipt.calendar[0].attendance_ids,fields:["dayofweek","hour_from","hour_to","day_period"]});receipt.after=await identity();receipt.completed=true;
}catch(e){receipt.failure=e.message;}finally{finish();}
