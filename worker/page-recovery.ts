import { logError, logEvent } from "../lib/server/log";

const recoveryHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>TNGO TV — Please try again</title><style>body{margin:0;background:#101511;color:#f5f5ef;font:18px/1.6 system-ui}main{max-width:640px;margin:8vh auto;padding:24px}a{color:inherit;display:inline-block;padding:12px;border:1px solid;margin:8px 8px 8px 0}a:focus-visible{outline:3px solid #d8ff55;outline-offset:4px}h1{overflow-wrap:anywhere}</style></head><body><main aria-labelledby="recovery-title"><p>TNGO TV</p><h1 id="recovery-title">This page could not load.</h1><p>Please try again, or return to the homepage.</p><a href="">Try again</a><a href="/">Return to TNGO home</a></main></body></html>`;

/** The designed page the Worker renders, with status 404, for unlisted document addresses. */
export const NOT_FOUND_PAGE = "/page-not-found";

/** A browser asking for a whole page (not data, an API answer or a Flight payload). */
export function isDocumentRequest(request: Request) {
  const url = new URL(request.url);
  return (
    request.method === "GET" &&
    !url.pathname.startsWith("/api/") &&
    !url.pathname.startsWith("/_") &&
    !request.headers.has("rsc") &&
    !url.searchParams.has("_rsc") &&
    !url.pathname.endsWith(".rsc") &&
    (request.headers.get("sec-fetch-dest") === "document" ||
      (request.headers.get("accept") || "").includes("text/html"))
  );
}

export async function withPageRecovery(
  request: Request,
  load: () => Promise<Response>,
): Promise<Response> {
  const document = isDocumentRequest(request);
  const fallback = (status = 503) =>
    new Response(recoveryHtml, {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "private, no-store",
        "x-robots-tag": "noindex, nofollow",
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      },
    });
  let response: Response;
  try {
    response = await load();
  } catch (error) {
    if (!document) throw error;
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.page.render", error, { request, status: 503 });
    return fallback();
  }
  if (
    document &&
    response.status >= 500 &&
    !(response.headers.get("content-type") || "").includes("text/x-component")
  ) {
    await response.body?.cancel().catch((error) => {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.page.cancel", error, { request, status: response.status });
    });
    if (!request.signal.aborted)
      logEvent("public.page.response", {
        request,
        status: response.status,
      });
    return fallback(response.status);
  }
  return response;
}
