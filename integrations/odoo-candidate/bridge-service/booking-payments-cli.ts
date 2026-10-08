import path from "node:path";
import {userInfo} from "node:os";
import {pathToFileURL} from "node:url";
import {createFileStore,readVpsApiKey} from "../catalog-service/file-store.js";
import {readBridgeToken} from "./private-tokens.js";
import {readBookingPaymentMappings} from "./booking-mappings.js";
import {createBookingPaymentBridgeClient} from "../../../lib/server/booking-payment-bridge-client";
import {createBookingPaymentVpsBridge} from "../../../lib/server/booking-payment-vps-bridge";
import {parseBookingPaymentBridgeRequest} from "../../../lib/domain/booking-payment-bridge";
import type {BookingPaymentMapping} from "../../../lib/domain/booking-payments";
import {CommerceError} from "../../../lib/domain/commerce-policy";
function argsFor(argv:string[]){
 const args:Record<string,string>={};if(argv.length%2)throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
 const allowed=["--origin","--booking-id","--mapping-file","--token-dir","--journal-dir"];
 for(let n=0;n<argv.length;n+=2){
  if(!allowed.includes(argv[n])||Object.hasOwn(args,argv[n])||!argv[n+1]||argv[n+1].startsWith("--"))throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
  args[argv[n]]=argv[n+1];
 }
 if(!["https://tngo.tv","https://tngotv.com"].includes(args["--origin"]))throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
 parseBookingPaymentBridgeRequest({operation:"read",bookingId:args["--booking-id"]});
 if(!args["--mapping-file"])throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
 for(const key of ["--mapping-file","--token-dir","--journal-dir"])if(args[key]&&(!path.isAbsolute(args[key])||path.normalize(args[key])!==args[key]))
  throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
 return args;
}
export async function main(argv=process.argv.slice(2)){
 try{
  const args=argsFor(argv),bookingId=args["--booking-id"];
  // Validate explicit identity configuration before touching any credential.
  const initial=await readBookingPaymentMappings(args["--mapping-file"]);
  if(!initial?.some((m:BookingPaymentMapping)=>m.bookingId===bookingId))throw new CommerceError("BOOKING_PAYMENT_MAPPING_REQUIRED",409);
  const token=await readBridgeToken("commerce",args["--token-dir"]);
  const journalDir=args["--journal-dir"]??path.join(userInfo().homedir,".tngo-odoo","bridge","booking-payments",bookingId);
  if(path.resolve(journalDir)===path.dirname(args["--mapping-file"]))throw new CommerceError("BOOKING_BRIDGE_INVALID_ARGUMENT",400);
  const service=createBookingPaymentVpsBridge({origin:args["--origin"],client:createBookingPaymentBridgeClient({origin:args["--origin"],token}),
   mappings:{get:async id=>(await readBookingPaymentMappings(args["--mapping-file"]))?.find((m:BookingPaymentMapping)=>m.bookingId===id)??null},
   journal:createFileStore(journalDir),getApiKey:async()=>{
    const key=await readVpsApiKey();if(typeof key!=="string"||key===token)throw new CommerceError("BOOKING_BRIDGE_CONFIGURATION_INVALID",500);return key;
   }});
  const result=await service.run(bookingId);process.stdout.write(JSON.stringify(result)+"\n");return 0;
 }catch(error){
  const code=error&&typeof error==="object"&&"code"in error&&typeof error.code==="string"&&/^[A-Z_]{1,80}$/.test(error.code)?error.code:"BOOKING_BRIDGE_FAILED";
  process.stdout.write(JSON.stringify({ok:false,code})+"\n");return 1;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
