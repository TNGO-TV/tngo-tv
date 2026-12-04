import { publicBrowsingPage } from "../lib/domain/public-browsing";

function appendDirective(headers: Headers, name: string, directive: string) {
  const current = (headers.get(name) ?? "")
    .toLowerCase()
    .split(",")
    .map((value) => value.trim());
  if (!current.includes(directive.toLowerCase()) && !(name === "vary" && current.includes("*"))) {
    headers.append(name, directive);
  }
}

function preferredEncoding(accepted: string) {
  const weights = new Map<string, number>();
  for (const item of accepted.toLowerCase().split(",")) {
    const match = /^\s*([\w*-]+)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(
      item,
    );
    if (match) weights.set(match[1], Number(match[2] ?? 1));
  }
  let best: string | undefined;
  let quality = 0;
  for (const encoding of ["br", "gzip"]) {
    const weight = weights.get(encoding) ?? weights.get("*") ?? 0;
    if (weight > quality && weight >= (weights.get("identity") ?? 0)) {
      best = encoding;
      quality = weight;
    }
  }
  return best;
}

export function applyPublicHtmlHeaders(headers: Headers, request: Request) {
  if (!publicBrowsingPage(new URL(request.url).pathname)) return;

  // Disallow proxy-injected analytics. The Worker must then supply its own compression.
  appendDirective(headers, "cache-control", "no-transform");
  appendDirective(headers, "vary", "Accept-Encoding");
  if (headers.has("content-encoding")) return;
  const clientEncoding = request.cf?.clientAcceptEncoding;
  const encoding = preferredEncoding(
    typeof clientEncoding === "string"
      ? clientEncoding
      : (request.headers.get("accept-encoding") ?? ""),
  );
  if (encoding) {
    // A Workers Response automatically encodes the body for this header during delivery.
    headers.set("content-encoding", encoding);
    headers.delete("content-length");
  }
}
