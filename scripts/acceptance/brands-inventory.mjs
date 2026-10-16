// Hosted-secret read-only inventory. Never serialize raw settings or binding values.
import {writeFile} from 'node:fs/promises';
const token=process.env.CLOUDFLARE_API_TOKEN;if(!token)throw Error('Hosted Cloudflare credential missing');
if(process.argv.length!==2)throw Error('Inventory accepts no arguments');const expected=process.env.EXPECTED_VERSION;
if(process.env.CLOUDFLARE_ACCOUNT_ID!==process.env.PRODUCTION_ACCOUNT_ID)throw Error('Wrangler account must equal validated production account');
async function api(path){const r=await fetch('https://api.cloudflare.com/client/v4/'+path,{headers:{Authorization:'Bearer '+token}});let x;try{x=await r.json()}catch{throw Error('Cloudflare non-JSON response')};if(!r.ok||!x.success)throw Error('Cloudflare read failed HTTP '+r.status);return x.result;}
const account=process.env.PRODUCTION_ACCOUNT_ID;if(!/^[0-9a-f]{32}$/.test(account??''))throw Error('Require Command-pinned production account ID');const actualAccount=await api('accounts/'+account);if(actualAccount.id!==account)throw Error('Pinned account validation failed');const db=await api('accounts/'+account+'/d1/database/1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5');if(db.uuid!=='1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5'||db.name!=='tngo-tv')throw Error('Pinned production D1 validation failed');
const base=`accounts/${account}/workers/scripts/tngo-tv`;
const deploy=await api(base+'/deployments');const active=deploy.deployments[0];if(active.versions.length!==1||active.versions[0].percentage!==100)throw Error('Require one 100-percent live version');const version=active.versions[0].version_id;
if(expected&&expected!==version)throw Error('Current Worker version changed; no switch allowed');
const settings=await api(base+'/settings');const detail=await api(base+'/versions/'+version);
const safeBindings=settings.bindings.map(b=>{const o={name:b.name,type:b.type};switch(b.type){case'd1':o.target=b.id;break;case'r2_bucket':o.target=b.bucket_name;if(b.jurisdiction)o.jurisdiction=b.jurisdiction;break;case'plain_text':case'secret_text':case'images':case'assets':break;default:o.unsupported=true;}return o;}).sort((a,b)=>a.name.localeCompare(b.name));
const compatibility={date:settings.compatibility_date,flags:[...(settings.compatibility_flags??[])].sort()};
const message=detail.annotations?.['workers/message']??detail.metadata?.annotations?.['workers/message']??'';
const resourceEtag=d=>{const e=d.resources?.script?.etag??d.resources?.script?.hash??null;return typeof e==='string'&&/^[\w:.-]{8,160}$/.test(e)?e:null;};
const versions=await api(base+'/versions');const recent=[];for(const item of (versions.items??[]).slice(0,12)){const d=item.id===version?detail:await api(base+'/versions/'+item.id);const annotation=d.annotations?.['workers/message']??d.metadata?.annotations?.['workers/message']??'';recent.push({version_id:item.id,created_on:d.metadata?.created_on??null,source_sha_hint:typeof annotation==='string'?annotation.match(/\b[0-9a-f]{40}\b/)?.[0]??annotation.match(/\b[0-9a-f]{12}\b/)?.[0]??null:null,platform_script_resource_fingerprint:resourceEtag(d)});}
const safe={platform_script_resource_fingerprint:resourceEtag(detail),recent_versions:recent,account_id:account,worker:'tngo-tv',active_version:version,deployment_id:active.id,source_sha_hint:message.match(/\b[0-9a-f]{40}\b/)?.[0]??message.match(/\b[0-9a-f]{12}\b/)?.[0]??null,compatibility,bindings:safeBindings};
await writeFile('brands-safe-inventory.json',JSON.stringify(safe,null,2)+'\n');console.log(JSON.stringify(safe));
