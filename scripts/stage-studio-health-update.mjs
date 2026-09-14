import {readFile,writeFile,rename,unlink,lstat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const approvedOld='b6187dd1f6bda05553a5cdc5aeefb903ff5558dbaae48b4088dd2503ad902146';
const approvedNew='88c26db4762bfdd741170b1f419da8effa1dd3351975d5aa358e3a591e2c6838';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

// Central's reviewed installer. Default is read-only; never reads credentials or restarts services.
export async function stageHealthUpdate({target=resolve(homedir(),'.local/share/tngo-tv/recovery/media-recovery-health.mjs'),apply=false}={}) {
 const candidate=await readFile(new URL('./media-recovery-health.mjs',import.meta.url));
 if(hash(candidate)!==approvedNew)throw Error('Candidate differs from the reviewed source; review required.');
 const info=await lstat(target);if(!info.isFile()||info.isSymbolicLink())throw Error('Installed script must be a regular file.');
 const installed=await readFile(target);const installedSha256=hash(installed);
 if(installedSha256!==approvedOld&&installedSha256!==approvedNew)throw Error('Installed script changed since review; do not overwrite it.');
 const summary={mode:apply?'apply':'check',installedSha256,candidateSha256:approvedNew,alreadyCurrent:installedSha256===approvedNew,changed:false};
 if(!apply||summary.alreadyCurrent)return summary;
 const backup=target+'.before-'+approvedOld.slice(0,12);
 try{await writeFile(backup,installed,{flag:'wx',mode:0o600});}catch(e){if(e.code!=='EEXIST'||hash(await readFile(backup))!==approvedOld)throw e;}
 const staging=target+'.stage-'+randomUUID();
 try {
  await writeFile(staging,candidate,{flag:'wx',mode:info.mode&0o777});
  if(hash(await readFile(target))!==approvedOld)throw Error('Installed script changed during staging; update stopped.');
  await rename(staging,target);
 } finally {await unlink(staging).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 return {...summary,changed:true,backupSha256:approvedOld,installedSha256:hash(await readFile(target))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.slice(2).some(arg=>!['--check','--apply'].includes(arg))||process.argv.includes('--check')&&process.argv.includes('--apply'))throw Error('Use --check or --apply.');
 try{console.log(JSON.stringify(await stageHealthUpdate({apply:process.argv.includes('--apply')}),null,2));}catch(error){console.error(error.message);process.exitCode=1;}
}
