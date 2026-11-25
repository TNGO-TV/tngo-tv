import {readFile} from 'node:fs/promises';
// Offline readiness inventory. This never contacts providers or changes timers.
const config=JSON.parse(await readFile(new URL('../ops/studios-operations.json',import.meta.url),'utf8'));
const required=['backup.destination','backup.keyCustodian','backup.retentionDays','backup.recoveryPointMinutes','backup.recoveryTimeMinutes','backup.restoreExecutor','alerts.destination','alerts.operator'];
const missing=required.filter(path=>path.split('.').reduce((value,key)=>value?.[key],config)==null);
console.log(JSON.stringify({mode:'offline-readiness-only',siteId:config.siteId,missingInputs:missing,operationallyComplete:missing.length===0},null,2));
if(missing.length)process.exitCode=2;
