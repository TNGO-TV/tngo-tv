import { logError } from "./log";
import { CommerceError } from "../domain/commerce-policy";
/** Bound authenticated mutations even when a caller omits Content-Length. */
export async function readBillingInput(request: Request): Promise<Record<string, unknown>> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > 8192))
    throw new CommerceError("INVALID_INPUT", 413);
  if (!request.body) throw new CommerceError("INVALID_INPUT");
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel().catch((error) => {
          if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
            logError("payments.billing.cancel-reader", error, { request });
        });
        throw new CommerceError("INVALID_INPUT", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new CommerceError("INVALID_INPUT");
  }
}
