import path from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const ORIGINS=new Set(['https://tngo.tv','https://tngotv.com']);
const CODES=new Set(['NETWORK_ERROR','TIMEOUT','SOURCE_FAILED','ODOO_FAILED','ACK_FAILED','DELIVERY_UNAVAILABLE','STORE_FAILED','WRITER_BUSY','RECONCILIATION_REQUIRED','ENQUIRY_CHANGED','DUPLICATE_LEAD','LEAD_MISMATCH','ACK_CONFLICT','INVALID_RESPONSE','UNAUTHORIZED','CONFIGURATION_ERROR','ROUTING_UNAVAILABLE','UNSAFE_STORAGE','INVALID_STORED_STATE','LINUX_REQUIRED','SOURCE_UNAVAILABLE','EVENT_UNAVAILABLE']);
const safeCode=error=>{try{const code=Object.getOwnPropertyDescriptor(error,'code')?.value;return CODES.has(code)?code:'INVALID_RESPONSE';}catch{return 'INVALID_RESPONSE';}};
function failure(code){return Object.assign(new Error(code),{code});}

/** Reuse the preserved exporter and its durable pre-create journal. This runner never resets that journal. */
export function createReliableEnquiryPass({bridgeFactory,client,crmStore,odooClient,routing,reportFailure}){
 if(typeof bridgeFactory!=='function'||typeof reportFailure!=='function')throw failure('CONFIGURATION_ERROR');
 return {async run(){
  let active=null,phase='export',acknowledged=0;
  const observed={
   nextEnquiries:(...args)=>client.nextEnquiries(...args),
   async readEnquiry(event){active=event;phase='export';return client.readEnquiry(event);},
   async ackEnquiry(event,receipt){active=event;phase='acknowledgement';const result=await client.ackEnquiry(event,receipt);acknowledged++;active=null;return result;},
  };
  try{return await bridgeFactory({client:observed,crmStore,odooClient,routing}).run();}
  catch(error){
   const code=safeCode(error);
   if(!active||['UNAUTHORIZED','CONFIGURATION_ERROR','ROUTING_UNAVAILABLE','UNSAFE_STORAGE','INVALID_STORED_STATE','LINUX_REQUIRED','SOURCE_UNAVAILABLE','EVENT_UNAVAILABLE'].includes(code))
    return {ok:false,code,phase,acknowledged,failureRecorded:false};
   const input={eventId:active.id,expectedVersion:active.version,attemptId:'odoo_attempt_'+randomUUID(),phase,code};
   try{
    const saved=await reportFailure(input);
    if(saved?.recorded===false&&saved.alreadyAcknowledged===true)
     return {ok:true,code:'ACKNOWLEDGEMENT_RECONCILED',acknowledged:acknowledged+1};
    if(saved?.recorded!==true||saved.alreadyAcknowledged!==false||saved.attemptId!==input.attemptId||saved.eventId!==input.eventId
      ||saved.expectedVersion!==input.expectedVersion||saved.phase!==phase||saved.code!==code||!Number.isSafeInteger(saved.attempts)||saved.attempts<1
      ||typeof saved.retryable!=='boolean'||!(saved.nextRetryAt===null||typeof saved.nextRetryAt==='string'&&Number.isFinite(Date.parse(saved.nextRetryAt))))
     throw failure('INVALID_RESPONSE');
    return {ok:false,code,phase,acknowledged,failureRecorded:true,attempts:saved.attempts,retryable:saved.retryable,nextRetryAt:saved.nextRetryAt};
   }catch{return {ok:false,code:'FAILURE_REPORT_UNAVAILABLE',deliveryCode:code,phase,acknowledged,failureRecorded:false};}
  }
 }};
}

/** Fixed authenticated app endpoint; bounded body and total deadline, no generic RPC proxy. */
export function createFailureReporter({origin,token,fetch:fetchImpl=globalThis.fetch,timeoutMs=15000}){
 if(!ORIGINS.has(origin)||!/^[a-f0-9]{64}$/.test(token)||typeof fetchImpl!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)
  throw failure('CONFIGURATION_ERROR');
 return async input=>{
  const keys=['eventId','expectedVersion','attemptId','phase','code'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||Object.keys(input).some(key=>!keys.includes(key))
    ||!['eventId','attemptId'].every(key=>typeof input[key]==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(input[key]))
    ||!Number.isSafeInteger(input.expectedVersion)||input.expectedVersion<1||!['export','acknowledgement'].includes(input.phase)||!CODES.has(input.code))
   throw failure('CONFIGURATION_ERROR');
  const controller=new AbortController();let timer,reader;
  const work=(async()=>{
   const url=origin+'/api/internal/odoo/enquiries';
   const response=await fetchImpl(url,{method:'POST',redirect:'manual',credentials:'omit',cache:'no-store',signal:controller.signal,
    headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json'},body:JSON.stringify({operation:'report-failure',...input})});
   if(controller.signal.aborted){await response.body?.cancel().catch(()=>{});throw failure('TIMEOUT');}
   if(response.redirected||response.status>=300&&response.status<400||response.url&&response.url!==url){await response.body?.cancel().catch(()=>{});throw failure('INVALID_RESPONSE');}
   if(!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??'')){await response.body?.cancel().catch(()=>{});throw failure('INVALID_RESPONSE');}
   const declared=response.headers.get('content-length');
   if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>16384)){await response.body?.cancel().catch(()=>{});throw failure('INVALID_RESPONSE');}
   reader=response.body?.getReader();if(!reader)throw failure('INVALID_RESPONSE');
   const chunks=[];let bytes=0;
   for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>16384){await reader.cancel();throw failure('INVALID_RESPONSE');}chunks.push(part.value);}
   const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,bytes)));
   if(response.status!==200)throw failure(CODES.has(result?.error)?result.error:'INVALID_RESPONSE');
   return result;
  })();
  try{return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reader?.cancel().catch(()=>{});reject(failure('TIMEOUT'));},timeoutMs);})]);}
  catch(error){throw failure(safeCode(error));}
  finally{clearTimeout(timer);controller.abort();try{reader?.releaseLock();}catch{/* Cancelled reader may still be settling. */}}
 };
}

/** Explicit server-owned source directory only; never inferred from a request or downloaded dynamically. */
export async function loadOdooFoundation(directory){
 if(typeof directory!=='string'||!path.isAbsolute(directory))throw failure('CONFIGURATION_ERROR');
 const root=await realpath(directory),modules={};
 for(const [name,relative] of Object.entries({bridge:'bridge-service/enquiries.js',client:'bridge-service/client.js',token:'bridge-service/private-tokens.js',
  crmClient:'crm-service/client.js',crmStore:'crm-service/file-store.js',credentials:'catalog-service/file-store.js',routing:'routing.js',routingReader:'bridge-service/routing-config.js'})){
  const candidate=await realpath(path.join(root,relative));
  if(!candidate.startsWith(root+path.sep)||!(await stat(candidate)).isFile())throw failure('CONFIGURATION_ERROR');
  modules[name]=await import(pathToFileURL(candidate).href);
 }
 return modules;
}
export async function main(argv=process.argv.slice(2),{output=value=>process.stdout.write(JSON.stringify(value)+'\n'),foundationLoader=loadOdooFoundation}={}){
 try{
  const [command,...rest]=argv,allowed=['--foundation-dir','--origin','--token-dir','--crm-dir','--routing-config'];
  if(command!=='run'||rest.length%2)throw failure('CONFIGURATION_ERROR');
  const args={};for(let i=0;i<rest.length;i+=2){if(!allowed.includes(rest[i])||args[rest[i]]!==undefined||!rest[i+1])throw failure('CONFIGURATION_ERROR');args[rest[i]]=rest[i+1];}
  if(!ORIGINS.has(args['--origin'])||!path.isAbsolute(args['--foundation-dir']??'')||!path.isAbsolute(args['--routing-config']??'')||['--token-dir','--crm-dir'].some(k=>args[k]!==undefined&&!path.isAbsolute(args[k])))
   throw failure('CONFIGURATION_ERROR');
  const foundation=await foundationLoader(args['--foundation-dir']);
  const routing=foundation.routing.parseRoutingConfiguration(await foundation.routingReader.readRoutingConfigurationFile(args['--routing-config']));
  if(!routing)throw failure('ROUTING_UNAVAILABLE');
  const token=await foundation.token.readBridgeToken('enquiries',args['--token-dir']);
  const apiKey=await foundation.credentials.readVpsApiKey();
  if(token===apiKey)throw failure('CONFIGURATION_ERROR');
  const result=await createReliableEnquiryPass({bridgeFactory:foundation.bridge.createEnquiryBridge,
   routing,client:foundation.client.createBridgeClient({origin:args['--origin'],enquiriesToken:token,routing}),
   crmStore:foundation.crmStore.createCrmFileStore(args['--crm-dir']),odooClient:foundation.crmClient.createCrmClient({apiKey,routing}),
   reportFailure:createFailureReporter({origin:args['--origin'],token})}).run();
  output(result);return result.ok?0:1;
 }catch(error){output({ok:false,code:safeCode(error)});return 1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)process.exitCode=await main();
