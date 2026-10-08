// Offline CLI: plan.json samples.json provider[,provider]. JSON report on stdout.
import {readFile,stat} from "node:fs/promises";
import {summarizeRegionalPlayback} from "../lib/regional-playback-evidence.mjs";
async function jsonFile(path) {
 const info=await stat(path);
 if(!info.isFile() || info.size > 16*1024*1024)throw Error("REGIONAL_FILE_INVALID");
 return JSON.parse(await readFile(path,"utf8"));
}
try {
 const args=process.argv.slice(2);
 if(args.length!==3)throw Error("Usage: node scripts/acceptance/summarize-regional-playback.mjs plan.json samples.json cloudflare_stream");
 const plan=await jsonFile(args[0]),samples=await jsonFile(args[1]);
 console.log(JSON.stringify(summarizeRegionalPlayback(plan,args[2].split(","),samples),null,2));
} catch(error) {
 console.error(error instanceof Error && /^(REGIONAL_|Usage:)/.test(error.message) ? error.message : "REGIONAL_EVIDENCE_READ_FAILED");
 process.exitCode=1;
}
