// Run from the integrated T5 source. Does not deploy, migrate a real DB, or contact providers.
import {spawnSync} from 'node:child_process';import {existsSync} from 'node:fs';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
const packages={A:['social-phase1','social-community','social-night-feed','social-profile-night','social-comments-ui','social-notifications-ui'],B:['social-moderation-night','social-phase1'],C:['social-crop-night'],D:['watch-progress-night','watch-film-player','watch-actions','public-watch-page','public-watch-film','watch-cache'],E:['search-night'],F:['thread5-boundaries']};
const selection=process.argv[2]??'all';if(selection!=='all'&&!Object.hasOwn(packages,selection))throw Error('Choose A, B, C, D, E, F or all');
const names=[...new Set((selection==='all'?Object.values(packages).flat():packages[selection]).map(name=>'tests/'+name+'.test.mjs'))];
const missing=names.filter(name=>!existsSync(root+name));if(missing.length)throw Error('Required T5 package source has not been integrated: '+missing.join(', '));
console.log('T5 local acceptance; Node '+process.version+'; package '+selection);
const result=spawnSync(process.execPath,['--test','--test-concurrency=2',...names],{cwd:root,stdio:'inherit',timeout:600000});if(result.error)throw result.error;if(result.status!==0)process.exitCode=result.status??1;
