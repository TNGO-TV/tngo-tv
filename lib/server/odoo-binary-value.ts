/**
 * Decode a bounded Odoo Binary read value. Odoo 20 returns {content,size,filename?};
 * older verified transports return canonical base64. Native names never become
 * download names. Attachment ownership, checksum and post-read checks remain the
 * caller's responsibility.
 */
export function decodeOdooBinaryValue(value:unknown,expectedBytes:number,maxBytes:number):Uint8Array<ArrayBuffer>|null{
 if(!Number.isSafeInteger(expectedBytes)||expectedBytes<=0||!Number.isSafeInteger(maxBytes)||maxBytes<=0||expectedBytes>maxBytes)return null;
 let encoded:unknown=value;
 if(value&&typeof value==="object"&&!Array.isArray(value)){
  const report=value as Record<string,unknown>,keys=Object.keys(report).sort().join(" ");
  if(!["content size","content filename size"].includes(keys)||report.size!==expectedBytes
   ||Object.hasOwn(report,"filename")&&(typeof report.filename!=="string"||report.filename.length>1024))return null;
  encoded=report.content;
 }
 if(typeof encoded!=="string"||!encoded||encoded.length>Math.ceil(maxBytes/3)*4||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))return null;
 let decoded:string;try{decoded=atob(encoded);}catch{return null;}
 if(btoa(decoded)!==encoded||decoded.length!==expectedBytes)return null;
 return Uint8Array.from(decoded,char=>char.charCodeAt(0));
}
