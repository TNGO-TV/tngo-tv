import { constantTimeEqual, hmacSha256Hex } from "./crypto";

/** Mux allows five minutes between signing and receipt. */
export const MUX_WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * Verifies Mux's `mux-signature` header (`t=<unix seconds>,v1=<hex HMAC-SHA256>`), signed over
 * `<t>.<raw body>` with the endpoint's signing secret. Any v1 value may match; the timestamp must
 * be within the tolerance.
 */
export async function verifyMuxWebhook(
  rawBody: string,
  header: string | null,
  secret: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  const key = secret?.trim() ?? "";
  if (!key || !header) return false;
  let timestamp = Number.NaN;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [name, ...rest] = part.trim().split("=");
    const value = rest.join("=");
    if (name === "t" && /^\d{1,12}$/.test(value)) timestamp = Number(value);
    else if (name === "v1" && /^[a-f0-9]{64}$/i.test(value)) signatures.push(value.toLowerCase());
  }
  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(nowSeconds - timestamp) > MUX_WEBHOOK_TOLERANCE_SECONDS ||
    !signatures.length
  )
    return false;
  const expected = await hmacSha256Hex(key, `${timestamp}.${rawBody}`);
  return signatures.some((signature) => constantTimeEqual(expected, signature));
}

export type MuxWebhookEvent = {
  id: string;
  type: string;
  object?: { type?: string; id?: string };
  data?: { id?: string };
};

/** A Mux event envelope with the fields TNGO acts on; anything else is rejected. */
export function parseMuxWebhookEvent(rawBody: string): MuxWebhookEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    return null;
  }
  const event = value as MuxWebhookEvent | null;
  if (
    !event ||
    typeof event !== "object" ||
    typeof event.id !== "string" ||
    !/^[A-Za-z0-9-]{8,80}$/.test(event.id) ||
    typeof event.type !== "string" ||
    !/^[a-z_.]{3,80}$/.test(event.type)
  )
    return null;
  return event;
}

/** Reads at most `maximumBytes` of a webhook body as text; larger bodies are refused. */
export async function readWebhookBody(request: Request, maximumBytes: number) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel();
        throw new Error("MUX_WEBHOOK_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}
