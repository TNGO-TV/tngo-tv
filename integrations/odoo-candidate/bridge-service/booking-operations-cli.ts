import path from "node:path";
import {userInfo} from "node:os";
import {pathToFileURL} from "node:url";
import {createFileStore,readVpsApiKey} from "../catalog-service/file-store.js";
import {readBridgeToken} from "./private-tokens.js";
import {CommerceError} from "../../../lib/domain/commerce-policy";
import {bookingOperationBridgeId} from "../../../lib/domain/booking-operation-bridge";
import {createBookingOperationBridgeClient} from "../../../lib/server/booking-operation-bridge-client";
import {createBookingOperationVpsBridge} from "../../../lib/server/booking-operation-vps-bridge";
export function bookingOperationArguments(argv:string[]){
 const args:Record<string,string>={},allowed=["--origin","--operation-id","--mapping-id","--token-dir","--journal-dir","--reserve-action-id","--reserve-model-id","--cancel-action-id","--cancel-model-id","--admin-group-id"];
 const invalid=()=>{throw new CommerceError("BOOKING_OPERATION_ARGUMENT_INVALID",400);};
 if(argv.length%2)invalid();
 for(let n=0;n<argv.length;n+=2){if(!allowed.includes(argv[n])||Object.hasOwn(args,argv[n])||!argv[n+1]||argv[n+1].startsWith("--"))invalid();args[argv[n]]=argv[n+1];}
 if(!["https://tngo.tv","https://tngotv.com"].includes(args["--origin"])||!bookingOperationBridgeId(args["--operation-id"])||!/^booking_mapping_[a-f0-9]{64}$/.test(args["--mapping-id"]))invalid();
 for(const key of ["--token-dir","--journal-dir"])if(args[key]&&(!path.isAbsolute(args[key])||path.normalize(args[key])!==args[key]||args[key]==="/"))invalid();
 const number=(key:string)=>{if(!/^[1-9][0-9]*$/.test(args[key]??"")||!Number.isSafeInteger(Number(args[key])))invalid();return Number(args[key]);};
 const administratorGroupId=number("--admin-group-id");
 const reservation=args["--reserve-action-id"]||args["--reserve-model-id"]?{actionId:number("--reserve-action-id"),modelId:number("--reserve-model-id"),administratorGroupId}:undefined;
 const cancellation=args["--cancel-action-id"]||args["--cancel-model-id"]?{actionId:number("--cancel-action-id"),modelId:number("--cancel-model-id"),administratorGroupId}:undefined;
 if(!reservation&&!cancellation)invalid();
 return {args,reservation,cancellation};
}
export async function main(argv=process.argv.slice(2)){
 try{
  const {args,reservation,cancellation}=bookingOperationArguments(argv),operationId=args["--operation-id"];
  const token=await readBridgeToken("commerce",args["--token-dir"]);
  const runner=createBookingOperationVpsBridge({origin:args["--origin"],client:createBookingOperationBridgeClient({origin:args["--origin"],token}),reservation,cancellation,
   journal:createFileStore(args["--journal-dir"]??path.join(userInfo().homedir,".tngo-odoo","bridge","booking-operations",operationId)),
   getApiKey:async()=>{const key=await readVpsApiKey();if(typeof key!=="string"||key===token)throw new CommerceError("BOOKING_OPERATION_BRIDGE_CONFIGURATION_INVALID",500);return key;}});
  process.stdout.write(JSON.stringify(await runner.run(operationId,args["--mapping-id"]))+"\n");return 0;
 }catch(error){
  const code=error&&typeof error==="object"&&"code"in error&&typeof error.code==="string"&&/^[A-Z_]{1,80}$/.test(error.code)?error.code:"BOOKING_OPERATION_BRIDGE_FAILED";
  process.stdout.write(JSON.stringify({ok:false,code})+"\n");return 1;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
