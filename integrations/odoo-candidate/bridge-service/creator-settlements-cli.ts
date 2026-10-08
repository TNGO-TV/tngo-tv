import path from "node:path";
import {userInfo} from "node:os";
import {pathToFileURL} from "node:url";
import {createFileStore,readVpsApiKey} from "../catalog-service/file-store.js";
import {readBridgeToken} from "./private-tokens.js";
import {readCreatorSettlementDescriptor} from "./creator-settlement-descriptor.js";
import {createCreatorSettlementBridgeClient} from "../../../lib/server/creator-settlement-bridge-client";
import {createCreatorSettlementVpsBridge} from "../../../lib/server/creator-settlement-vps-bridge";
import {parseCreatorSettlementBridgeInput} from "../../../lib/domain/creator-settlement-bridge";
import {CommerceError} from "../../../lib/domain/commerce-policy";
function argsFor(argv:string[]){
 const args:Record<string,string>={};if(argv.length%2)throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);
 const allowed=["--origin","--invoice-id","--descriptor-file","--token-dir","--journal-dir"];
 for(let n=0;n<argv.length;n+=2){if(!allowed.includes(argv[n])||Object.hasOwn(args,argv[n])||!argv[n+1]||argv[n+1].startsWith("--"))throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);args[argv[n]]=argv[n+1];}
 if(!["https://tngo.tv","https://tngotv.com"].includes(args["--origin"]))throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);
 parseCreatorSettlementBridgeInput({operation:"read",invoiceId:args["--invoice-id"]});
 if(!args["--descriptor-file"])throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);
 for(const key of ["--descriptor-file","--token-dir","--journal-dir"])if(args[key]&&(!path.isAbsolute(args[key])||path.normalize(args[key])!==args[key]))throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);
 return args;
}
export async function main(argv=process.argv.slice(2)){
 try{
  const args=argsFor(argv),invoiceId=args["--invoice-id"];
  await readCreatorSettlementDescriptor(args["--descriptor-file"]);
  const token=await readBridgeToken("commerce",args["--token-dir"]);
  const journalDir=args["--journal-dir"]??path.join(userInfo().homedir,".tngo-odoo","bridge","creator-settlements",invoiceId);
  if(path.resolve(journalDir)===path.dirname(args["--descriptor-file"]))throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_INVALID_ARGUMENT",400);
  const service=createCreatorSettlementVpsBridge({origin:args["--origin"],client:createCreatorSettlementBridgeClient({origin:args["--origin"],token}),
   descriptor:async()=>{const value=await readCreatorSettlementDescriptor(args["--descriptor-file"]);if(!value)throw new CommerceError("CREATOR_SETTLEMENT_DESCRIPTOR_FILE_UNAVAILABLE",503);return value;},journal:createFileStore(journalDir),getApiKey:async()=>{
    const key=await readVpsApiKey();if(typeof key!=="string"||key===token)throw new CommerceError("CREATOR_SETTLEMENT_BRIDGE_CONFIGURATION_INVALID",500);return key;
   }});
  process.stdout.write(JSON.stringify(await service.run(invoiceId))+"\n");return 0;
 }catch(error){
  const code=error&&typeof error==="object"&&"code"in error&&typeof error.code==="string"&&/^[A-Z_]{1,80}$/.test(error.code)?error.code:"CREATOR_SETTLEMENT_BRIDGE_FAILED";
  process.stdout.write(JSON.stringify({ok:false,code})+"\n");return 1;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
