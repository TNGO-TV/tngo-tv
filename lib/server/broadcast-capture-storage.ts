import { logError } from "./log";
import { sha256Hex } from "./crypto";
import type { CaptureSession, CaptureStorage } from "./broadcast-original-capture";

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function key(session: CaptureSession, relative: string) {
  if (
    !UUID.test(session.id) ||
    session.organization_id !== "org_tngo" ||
    session.channel_id !== "channel_tngo_originals" ||
    !/^(receipts\/[0-9]{8}\.json|segments\/[0-9]{8}\.bin)$/.test(relative)
  )
    throw Error("CAPTURE_STORAGE_BINDING_INVALID");
  return `private/broadcast-originals/org_tngo/channel_tngo_originals/${session.id}/${relative}`;
}
function receiptPath(index: number) {
  if (!Number.isSafeInteger(index) || index < 1 || index > 65536)
    throw Error("CAPTURE_RECEIPT_INVALID");
  return `receipts/${String(index).padStart(8, "0")}.json`;
}
/** Exact immutable object custody in the existing private bucket. No public URL,
 * provider master, caller-selected key, overwrite or deletion operation. */
export function createBroadcastCaptureStorage(bucket: R2Bucket) {
  async function read(session: CaptureSession, relative: string, limit: number) {
    const object = await bucket.get(key(session, relative));
    if (!object || object.size < 1 || object.size > limit)
      throw Error("CAPTURE_OBJECT_UNAVAILABLE");
    const bytes = new Uint8Array(await object.arrayBuffer());
    if (bytes.byteLength !== object.size || bytes.byteLength > limit)
      throw Error("CAPTURE_OBJECT_UNAVAILABLE");
    return bytes;
  }
  async function retain(
    session: CaptureSession,
    relative: string,
    bytes: Uint8Array,
    limit: number,
  ) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 1 || bytes.length > limit)
      throw Error("CAPTURE_OBJECT_INVALID");
    const objectKey = key(session, relative),
      digest = await sha256Hex(Uint8Array.from(bytes).buffer);
    // R2 conditional put prevents racing different content from replacing originals.
    // Always read back, including after an ambiguous write acknowledgement.
    try {
      await bucket.put(objectKey, bytes, {
        onlyIf: { etagDoesNotMatch: "*" },
        sha256: digest,
        customMetadata: {
          sessionId: session.id,
          contextSha256: session.context_sha256,
          sha256: digest,
        },
        httpMetadata: {
          contentType: "application/octet-stream",
          cacheControl: "private, no-store",
        },
      });
    } catch (error) {
      if (!(
        error instanceof Error &&
        (error.name === "AbortError" || error.name === "SyntaxError")
      ))
        logError("studio.capture.retain", error);

      /* The exact read below resolves a lost put response without overwriting. */
    }
    const actual = await read(session, relative, limit);
    if (
      actual.length !== bytes.length ||
      (await sha256Hex(Uint8Array.from(actual).buffer)) !== digest
    )
      throw Error("CAPTURE_OBJECT_CONFLICT");
  }
  const storage: CaptureStorage = {
    readReceipt: (session, index) => read(session, receiptPath(index), 8192),
    readSegment: (session, relative) => read(session, relative, 1024 * 1024),
    // Remote recovery enumerates explicitly supplied exact receipts. A mutable
    // remote journal boundary is never accepted as proof of an original spool.
    readJournalBoundary: async () => {
      throw Error("CAPTURE_LOCAL_JOURNAL_REQUIRED");
    },
  };
  return {
    ...storage,
    retainReceipt: (session: CaptureSession, index: number, bytes: Uint8Array) =>
      retain(session, receiptPath(index), bytes, 8192),
    retainSegment: (session: CaptureSession, relative: string, bytes: Uint8Array) =>
      retain(session, relative, bytes, 1024 * 1024),
  };
}
