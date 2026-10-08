import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {mkdir} from "node:fs/promises";
const root=fileURLToPath(new URL("../",import.meta.url)),out=root+".sites-runtime/creator-settlement-bridge";
await mkdir(out,{recursive:true,mode:0o700});
await build({absWorkingDir:root,entryPoints:["integrations/odoo-candidate/bridge-service/creator-settlements-cli.ts"],
 outfile:out+"/creator-settlements.mjs",bundle:true,platform:"node",target:"node22",format:"esm",packages:"external"});
console.log("Built isolated Creator settlement bridge; no service or job was started.");
