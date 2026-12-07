import type { FreeRequestSignals } from "../domain/free-viewing";

/**
 * Cloudflare's request metadata (country, network, bot score) is attached to the request the
 * Worker receives, not to the copy the application handler sees. The Worker copies the parts the
 * free tier needs into these internal headers, after removing any copy a client sent, so a route
 * can read them without trusting the browser.
 */
export const EDGE_SIGNAL_HEADERS = {
  country: "x-tngo-edge-country",
  asn: "x-tngo-edge-asn",
  botScore: "x-tngo-edge-bot-score",
  verifiedBot: "x-tngo-edge-verified-bot",
} as const;

type EdgeCf = {
  country?: unknown;
  asn?: unknown;
  botManagement?: { score?: unknown; verifiedBot?: unknown } | null;
};

/** Replaces client-sent copies of the edge headers with Cloudflare's own values. */
export function stampEdgeSignals(headers: Headers, cf: EdgeCf | null | undefined) {
  for (const name of Object.values(EDGE_SIGNAL_HEADERS)) headers.delete(name);
  if (!cf) return headers;
  if (typeof cf.country === "string" && /^[A-Z0-9]{2}$/.test(cf.country))
    headers.set(EDGE_SIGNAL_HEADERS.country, cf.country);
  if (typeof cf.asn === "number" && Number.isSafeInteger(cf.asn) && cf.asn > 0)
    headers.set(EDGE_SIGNAL_HEADERS.asn, String(cf.asn));
  const score = cf.botManagement?.score;
  if (typeof score === "number" && Number.isInteger(score) && score >= 1 && score <= 99)
    headers.set(EDGE_SIGNAL_HEADERS.botScore, String(score));
  if (cf.botManagement?.verifiedBot === true) headers.set(EDGE_SIGNAL_HEADERS.verifiedBot, "1");
  return headers;
}

/** Reads the signals the Worker stamped. Missing values stay unknown. */
export function readEdgeSignals(request: Request): FreeRequestSignals {
  const header = (name: string) => request.headers.get(name);
  const asn = Number(header(EDGE_SIGNAL_HEADERS.asn));
  const score = Number(header(EDGE_SIGNAL_HEADERS.botScore));
  return {
    country: header(EDGE_SIGNAL_HEADERS.country),
    asn: Number.isSafeInteger(asn) && asn > 0 ? asn : null,
    botScore: Number.isInteger(score) && score >= 1 && score <= 99 ? score : null,
    verifiedBot: header(EDGE_SIGNAL_HEADERS.verifiedBot) === "1",
  };
}
