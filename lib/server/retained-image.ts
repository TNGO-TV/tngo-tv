import { sha256Hex } from "./crypto";
type Identity = { key: string; byteSize: number; sha256: string; metadata: Record<string,string>; allowLegacyMetadata?: boolean };
/** Rehash exact retained bytes before recording success or delivering an image.
 * Existing cover records without metadata can retain playback only when their
 * stored size and SHA256 still match; new writes always require scoped metadata. */
export async function readRetainedImage(bucket:R2Bucket, identity:Identity) {
  const object=await bucket.get(identity.key);
  if(!object || !Number.isSafeInteger(identity.byteSize) || identity.byteSize<1 || identity.byteSize>10*1024*1024
    || object.size!==identity.byteSize || !/^[a-f0-9]{64}$/.test(identity.sha256))throw Error("IMAGE_ORIGINAL_UNVERIFIED");
  const metadata=object.customMetadata??{};
  if(!(identity.allowLegacyMetadata&&Object.keys(metadata).length===0)
    && Object.entries(identity.metadata).some(([key,value])=>metadata[key]!==value))throw Error("IMAGE_ORIGINAL_UNVERIFIED");
  const bytes=await object.arrayBuffer();
  if(bytes.byteLength!==identity.byteSize || await sha256Hex(bytes)!==identity.sha256)throw Error("IMAGE_ORIGINAL_UNVERIFIED");
  return {bytes,etag:object.etag,httpEtag:object.httpEtag,size:object.size};
}
export async function retainImage(bucket:R2Bucket, input:Identity & {bytes:ArrayBuffer;mimeType:string}) {
  try {
    await bucket.put(input.key,input.bytes,{onlyIf:{etagDoesNotMatch:"*"},sha256:input.sha256,
      httpMetadata:{contentType:input.mimeType,cacheControl:"private, no-store"},customMetadata:input.metadata});
  } catch { /* An exact readback resolves a lost write reply; never overwrite. */ }
  return readRetainedImage(bucket,{...input,allowLegacyMetadata:false});
}
