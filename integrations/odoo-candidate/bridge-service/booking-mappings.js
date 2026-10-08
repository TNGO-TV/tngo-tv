import {constants} from 'node:fs';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import {parseBookingPaymentMapping} from '../../../lib/domain/booking-payment-bridge.ts';
import {CommerceError} from '../../../lib/domain/commerce-policy.ts';
const invalid=()=>{throw new CommerceError('BOOKING_MAPPING_FILE_UNAVAILABLE',503)};
/** Explicit process-owner-installed data; no file creation, permission repair, symlink or environment override. */
export async function readBookingPaymentMappings(filename){
 if(process.platform!=='linux'||typeof filename!=='string'||!path.isAbsolute(filename)||path.normalize(filename)!==filename)invalid();
 const uid=process.getuid();if(uid!==process.geteuid())invalid();
 let current='/';
 try{
  const parts=path.dirname(filename).split('/').filter(Boolean);
  for(const [i,part]of parts.entries()){
   current=path.join(current,part);const s=await fs.lstat(current);
   if(!s.isDirectory()||s.isSymbolicLink()||![0,uid].includes(s.uid)||(s.mode&0o022)||(i===parts.length-1&&(s.uid!==uid||(s.mode&0o7777)!==0o700)))invalid();
  }
  const valid=s=>s.isFile()&&!s.isSymbolicLink()&&s.uid===uid&&s.nlink===1&&(s.mode&0o7777)===0o600&&s.size>0&&s.size<=131072;
  if(!valid(await fs.lstat(filename)))invalid();
  const handle=await fs.open(filename,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
   if(!valid(await handle.stat()))invalid();
   const bytes=Buffer.alloc(131073);let size=0;
   while(size<bytes.length){const r=await handle.read(bytes,size,bytes.length-size,null);if(!r.bytesRead)break;size+=r.bytesRead;}
   if(size>131072)invalid();
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size)));
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(' ')!=='companyId mappings mode schemaVersion websiteId'
    ||value.schemaVersion!==1||value.companyId!==1||value.websiteId!==1||value.mode!=='test'||!Array.isArray(value.mappings)||value.mappings.length>100)invalid();
   const mappings=value.mappings.map(parseBookingPaymentMapping);
   for(const key of ['bookingId','nativeEventId','nativeBookingId'])if(new Set(mappings.map(m=>m[key])).size!==mappings.length)invalid();
   return mappings;
  }finally{await handle.close();}
 }catch{invalid();}
}
