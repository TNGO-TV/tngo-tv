import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {mkdir} from "node:fs/promises";
const root=fileURLToPath(new URL("../",import.meta.url)),out=root+".sites-runtime/booking-payment-bridge";
await mkdir(out,{recursive:true,mode:0o700});
await build({absWorkingDir:root,entryPoints:["integrations/odoo-candidate/bridge-service/booking-payments-cli.ts"],
 outfile:out+"/booking-payments.mjs",bundle:true,platform:"node",target:"node22",format:"esm",packages:"external"});
console.log("Built isolated booking-payment bridge; no service or job was started.");
