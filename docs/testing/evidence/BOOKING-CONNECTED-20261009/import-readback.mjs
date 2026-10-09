import {client} from "./native.mjs";
const {rpc,identity,receipt,finish}=await client("import-readback");try{
receipt.before=await identity();receipt.xmlids=await rpc("ir.model.data","search_read",{domain:[["module","=","tngo_booking_operations_copy_20261009"]],fields:["name","model","res_id"],limit:30,order:"id asc"});
receipt.modules=await rpc("ir.module.module","search_read",{domain:[["name","=","tngo_booking_operations_copy_20261009"]],fields:["name","state"],limit:2,order:"id asc"});
receipt.fields=await rpc("ir.model.fields","search_read",{domain:[["model","=","calendar.event"],["name","like","x_tngo_booking"]],fields:["name","state"],limit:10,order:"id asc"});
receipt.wizardFields=await rpc("base.import.module","fields_get",{allfields:["state","import_message","modules_installed","module_names"],attributes:["type"]});const fields=Object.keys(receipt.wizardFields);if(fields.length)receipt.wizard=await rpc("base.import.module","read",{ids:[1],fields});
receipt.counts={};for(const model of ["appointment.type","appointment.resource","res.partner"])receipt.counts[model]=await rpc(model,"search_count",{domain:[["name","=","TNGo private booking acceptance 20261009"]]});receipt.after=await identity();receipt.completed=true;
}catch(e){receipt.failure=e.message;}finally{finish();}
