import {build} from "esbuild";
import {fileURLToPath} from "node:url";
import {mkdir} from "node:fs/promises";
const root=fileURLToPath(new URL("../",import.meta.url)),out=root+".sites-runtime/advertising-accounting-bridge";
await mkdir(out,{recursive:true,mode:0o700});
await build({absWorkingDir:root,entryPoints:["integrations/odoo-candidate/bridge-service/advertising-accounting-cli.ts"],
 outfile:out+"/advertising-accounting.mjs",bundle:true,platform:"node",target:"node22",format:"esm",packages:"external"});
console.log("Built isolated advertising-accounting bridge; no service or job was started.");
