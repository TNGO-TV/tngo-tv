import { dropClickText, redactCaptureProperties } from "../../lib/domain/product-analytics.ts";

const BLOCKED_PROPERTY_KEY =
  /launch|deep.?link|callback|invite|token|code|secret|email|e-mail|phone|password|authorization|cookie|referrer|current_url|pathname|url|query|search|params|file|stack|frame/i;
const SENSITIVE_TEXT_PATTERN =
  /(?:https?:\/\/|tv\.tngo\.app:\/\/|tngo:\/\/)[^\s"'<>]+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\+[1-9][0-9]{6,14}|(?:token|code|secret|password)=[^\s&"']+/gi;

function scrubString(value: string): string {
  return value.replace(SENSITIVE_TEXT_PATTERN, "[redacted]").slice(0, 240);
}

function scrubNested(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[redacted]";
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean" || value == null) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => scrubNested(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (BLOCKED_PROPERTY_KEY.test(k)) continue;
      out[k] = scrubNested(v, depth + 1);
    }
    return out;
  }
  return undefined;
}

/**
 * Strips identity sets, launch/callback/invite URLs, query strings, tokens,
 * emails, phones, and nested exception frames from any native analytics event.
 */
export function sanitizeNativeAnalyticsEvent<T extends Record<string, unknown>>(event: T): T {
  const copy: Record<string, unknown> = { ...event };
  delete copy.$set;
  delete copy.$set_once;
  if (copy.properties && typeof copy.properties === "object" && !Array.isArray(copy.properties)) {
    const props = { ...(copy.properties as Record<string, unknown>) };
    redactCaptureProperties(props);
    dropClickText(props);
    const safeProps: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props)) {
      if (BLOCKED_PROPERTY_KEY.test(key)) continue;
      if (key === "$exception_list") {
        safeProps[key] = scrubNested(value, 1);
        continue;
      }
      if (typeof value === "string") {
        if (SENSITIVE_TEXT_PATTERN.test(value)) {
          SENSITIVE_TEXT_PATTERN.lastIndex = 0;
          continue;
        }
        safeProps[key] = value.slice(0, 120);
      } else if (typeof value === "number" || typeof value === "boolean") {
        safeProps[key] = value;
      }
    }
    copy.properties = safeProps;
  }
  return copy as T;
}
