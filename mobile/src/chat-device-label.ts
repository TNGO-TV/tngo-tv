export const CHAT_DEVICE_LABEL_MAX_UNITS = 40;

/**
 * Clips a string to at most `maxUnits` UTF-16 code units without ever splitting
 * a UTF-16 surrogate pair (preserving complete non-BMP Unicode characters).
 */
function clipUtf16Safe(value: string, maxUnits: number): string {
  if (value.length <= maxUnits) return value;
  let end = maxUnits;
  // If the last retained code unit is a high surrogate (0xD800–0xDBFF), step back by 1.
  const last = value.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1;
  }
  return value.slice(0, end).trimEnd();
}

/**
 * Shared device label normalizer matching the server's 40-unit contract,
 * generic fallback, whitespace cleanup, and complete Unicode preservation (04/C11).
 */
export function normalizeDeviceLabel(os: string, isPad: boolean, model: unknown): string {
  if (os === "ios") return isPad ? "TNGO app on iPad" : "TNGO app on iPhone";
  const cleaned =
    typeof model === "string"
      ? model
          .replace(/[\u0000-\u001f\u007f]+/g, " ")
          .replace(/\s+/g, " ")
          .trim()
      : "";
  const candidate = cleaned ? `TNGO app on ${cleaned}` : "TNGO app on Android";
  const bounded = clipUtf16Safe(candidate, CHAT_DEVICE_LABEL_MAX_UNITS);
  return bounded || "TNGO app on Android";
}
