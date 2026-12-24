import { logError } from "../lib/server/log";
import { deviceFromRequest } from "../app/viewport";

export type PageMeasure = <T>(
  stage: "revision" | "edge" | "render",
  run: () => Promise<T>,
) => Promise<T>;
const unmeasured: PageMeasure = (_stage, run) => run();

/** Public pages that render the same for every visitor (no account, no cookies read on the
 * server): served from the edge copy, refreshed in the background once it is a minute old.
 * In-site navigation fetches the same pages as `<path>.rsc?_rsc=<hash>`; the hash covers every
 * header the payload varies by, so those payloads are kept per full URL too. */
const PUBLIC_PAGES = new Set([
  "/",
  "/news",
  "/calendar",
  "/creators",
  "/legal",
  "/brands",
  "/academy",
  "/shop",
]);
const PUBLIC_PATTERNS = [/^\/brands\/[a-z0-9-]+$/];
const FRESH_MS = 60_000;
const KEEP_MS = 86_400_000;
const STORED_AT = "x-tngo-stored-at";
const RSC_TYPE = "text/x-component";
const FLIGHT_HEADERS = [
  "rsc",
  "next-url",
  "next-router-state-tree",
  "next-router-segment-prefetch",
  "next-router-prefetch",
  "x-vinext-mounted-slots",
  "x-vinext-rsc-render-mode",
  "x-vinext-interception-context",
];

function publicPath(pathname: string) {
  return PUBLIC_PAGES.has(pathname) || PUBLIC_PATTERNS.some((pattern) => pattern.test(pathname));
}

// Only public page shells belong here. Account, checkout, enrolment and playback
// endpoints never participate. A detail page requires a publication generation.
function revisionedPath(path: string) {
  if (publicPath(path) || path === "/watch") return true;
  if (["/shop/cart", "/shop/orders", "/creators/onboarding", "/creators/sign-up"].includes(path))
    return false;
  return (
    /^\/(?:news|calendar|shop|creators|watch\/films)\/[a-zA-Z0-9_-]+$/.test(path) ||
    /^\/academy\/(?:advanced-skills|firearms-101|gunsmith|skills-and-training|sport-shooting|teach)$/.test(
      path,
    ) ||
    /^\/academy\/(?:upcoming|courses)\/[a-zA-Z0-9_-]+$/.test(path) ||
    /^\/academy\/teach\/onboarding\/[a-z-]+$/.test(path) ||
    /^\/academy\/courses\/[a-zA-Z0-9_-]+\/preview\/[a-zA-Z0-9_-]+$/.test(path)
  );
}

// Public page routes that do not currently use a cached page shell.
const uncachedPublicPages = new Set([
  "/advertise",
  "/brand-channel-guide",
  "/enquire",
  "/install",
  "/search",
  "/live-shopping",
  "/shooting-sports",
  "/sign-in",
  "/sign-up",
  "/tv",
  "/academy/teach/onboarding",
]);

export function isPublicPageRequest(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const path = new URL(request.url).pathname.replace(/\/$/, "").replace(/\.rsc$/, "") || "/";
  if (path === "/instructors/book") return false;
  return (
    revisionedPath(path) ||
    uncachedPublicPages.has(path) ||
    /^\/(?:businesses|instructors|legal)\/[a-zA-Z0-9_-]+$/.test(path) ||
    /^\/brands\/[a-z0-9-]+\/library$/.test(path) ||
    /^\/live-shopping\/[a-z0-9-]+$/.test(path)
  );
}

export function anonymousPageRequest(request: Request) {
  const query = new URL(request.url).searchParams;
  if (query.has("__clerk_handshake") || query.has("__clerk_handshake_nonce")) return false;
  const identityHeaders = [
    "authorization",
    "oai-authenticated-user-id",
    "oai-authenticated-user-email",
    "cf-access-jwt-assertion",
    "cf-access-authenticated-user-email",
  ];
  if (identityHeaders.some((header) => request.headers.has(header))) return false;
  const cookies = request.headers.get("cookie");
  // Unknown cookies may carry a session. Only inert analytics cookies may share a copy.
  return (
    !cookies ||
    cookies.split(";").every((part) => {
      const pair = part.trim();
      if (!pair.includes("=")) return !/session|auth|token|clerk/i.test(pair);
      return /^(?:ph_[A-Za-z0-9_-]+|_ga(?:_[A-Z0-9]+)?)=/.test(pair);
    })
  );
}

/** The page path of an in-site navigation payload (`/news.rsc`, `/.rsc` for the homepage). */
function rscPage(url: URL) {
  if (!url.pathname.endsWith(".rsc")) return null;
  const page = url.pathname.slice(0, -4) || "/";
  const params = [...url.searchParams.keys()];
  return params.length === 1 && params[0] === "_rsc" ? page : null;
}

export function publicPageCacheEligible(request: Request, revisioned = false) {
  if (
    request.method !== "GET" ||
    !anonymousPageRequest(request) ||
    [
      "next-action",
      "x-rsc-action",
      "x-vinext-prerender-secret",
      "x-vinext-revalidate",
      "next-hmr-refresh",
    ].some((header) => request.headers.has(header))
  )
    return false;
  const url = new URL(request.url);
  const rsc = rscPage(url);
  const allowed = revisioned ? revisionedPath : publicPath;
  if ((rsc ?? url.pathname) === "/watch" && request.headers.has("cookie")) return false;
  if (rsc !== null) return allowed(rsc);
  return (
    allowed(url.pathname) &&
    !url.search &&
    (request.headers.get("accept") ?? "").includes("text/html") &&
    !FLIGHT_HEADERS.some((header) => request.headers.has(header))
  );
}

/** Read from the D1 primary so withdrawal makes every previous variant unreachable
 * in every colo, including a stale refresh already in flight under an old key. */
export async function publicPageRevision(request: Request, db: D1Database) {
  const url = new URL(request.url);
  const path = rscPage(url) ?? url.pathname;
  if (path === "/legal") return "static";
  const group = path.split("/")[1];
  const columns = !group
    ? "p.home,p.news,p.calendar"
    : group === "news"
      ? "p.news,p.calendar,p.media,w.version"
      : group === "calendar"
        ? "p.calendar"
        : group === "academy"
          ? "p.academy"
          : group === "shop"
            ? "p.shop"
            : "p.media,w.version";
  // The published view exposes a scheduled approval at its due time, between writes.
  // Include that boundary in the same primary read as the shared generation.
  const newsClock =
    !group || group === "news" || group === "brands"
      ? `,(SELECT count(*) FROM news_articles WHERE state='Approved'
         AND scheduled_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS due`
      : "";
  const brandNews = group === "brands" ? ",p.news" : "";
  const primary = db.withSession?.("first-primary") ?? db;
  const row = await primary
    .prepare(
      `SELECT ${columns}${brandNews}${newsClock} FROM public_page_revisions p
    JOIN watch_public_revision w ON w.id=p.id WHERE p.id=1`,
    )
    .first<Record<string, number>>();
  if (!row || !Object.values(row).every(Number.isSafeInteger))
    throw new Error("Publication revision unavailable");
  return Object.values(row).join(".");
}

/** The edge key: the page, the build and the frame the server draws first (phone or desktop). */
export function publicPageKey(request: Request, build: string, revision?: string) {
  const url = new URL(request.url);
  url.searchParams.set("__public_build", build);
  if (revision !== undefined) {
    const page = rscPage(new URL(request.url)) ?? url.pathname;
    const field =
      page === "/watch"
        ? "__watch_revision"
        : /^\/brands(?:\/|$)/.test(page)
          ? "__brand_revision"
          : "__public_revision";
    url.searchParams.set(field, revision);
    if (request.headers.has("cookie")) url.searchParams.set("__anonymous_cookie", "1");
  }
  if (rscPage(new URL(request.url)) !== null) {
    for (const header of FLIGHT_HEADERS) {
      const value = request.headers.get(header);
      if (value !== null) url.searchParams.set("__" + header, value);
    }
  }
  url.searchParams.set("__public_device", deviceFromRequest(request.headers));
  return new Request(url.toString(), {
    headers: { accept: rscPage(new URL(request.url)) === null ? "text/html" : RSC_TYPE },
  });
}

function storable(response: Response, request: Request) {
  const type = response.headers.get("content-type") ?? "";
  const expected = rscPage(new URL(request.url)) === null ? "text/html" : RSC_TYPE;
  if (response.headers.has("set-cookie")) return false;
  if (new URL(request.url).pathname === "/news/latest" && response.status === 302) {
    const location = response.headers.get("location");
    if (!location || !URL.canParse(location, request.url)) return false;
    const target = new URL(location, request.url);
    return (
      target.origin === new URL(request.url).origin &&
      /^\/news(?:\/[a-z0-9-]+)?$/.test(target.pathname)
    );
  }
  return response.status === 200 && type.includes(expected);
}

function deliver(response: Response, state: string) {
  const headers = new Headers(response.headers);
  headers.delete(STORED_AT);
  for (const name of [
    "Cookie",
    "Authorization",
    "OAI-Authenticated-User-Id",
    "OAI-Authenticated-User-Email",
    "CF-Access-Jwt-Assertion",
    "CF-Access-Authenticated-User-Email",
    "User-Agent",
    "Sec-CH-UA-Mobile",
  ]) {
    headers.append("vary", name);
  }
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set("x-tngo-edge", state);
  return new Response(response.body, { status: response.status, headers });
}

/** Revisions this isolate read recently, by page group. */
const recentRevisions = new Map<string, { value: string; at: number }>();

function revisionGroup(request: Request) {
  const url = new URL(request.url);
  const path = rscPage(url) ?? url.pathname;
  return path === "/legal" ? "legal" : path.split("/")[1] || "home";
}

/**
 * The publication revision, remembered in this data centre for `ttlMs`.
 * Reading the D1 primary on every request costs a round trip to Western Europe,
 * even when the page itself is already at the edge. With a short window, a
 * cached page is served from the nearest data centre; a publish or withdrawal
 * still reaches every data centre within `ttlMs`. A ttl of 0 reads every time.
 */
export async function rememberedRevision(
  request: Request,
  db: D1Database,
  cache: Cache,
  ttlMs: number,
  now = Date.now(),
  measure: PageMeasure = unmeasured,
) {
  const read = () => measure("revision", () => publicPageRevision(request, db));
  if (ttlMs <= 0) return read();
  const group = revisionGroup(request);
  const local = recentRevisions.get(group);
  if (local && now - local.at >= 0 && now - local.at < ttlMs) return local.value;
  const key = new Request(`https://tngo.tv/__tngo_revision/${group}`);
  const shared = await measure("edge", () => cache.match(key)).catch((error) => {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.cache.read-revision", error, { request });
    return undefined;
  });
  if (shared) {
    const at = Number(shared.headers.get(STORED_AT) ?? 0);
    const value = await shared.text();
    if (value && Number.isFinite(at) && now - at >= 0 && now - at < ttlMs) {
      recentRevisions.set(group, { value, at });
      return value;
    }
  }
  const value = await read();
  recentRevisions.set(group, { value, at: now });
  await cache
    .put(
      key,
      new Response(value, {
        headers: {
          "cache-control": `public, max-age=${Math.ceil(ttlMs / 1000)}`,
          [STORED_AT]: String(now),
        },
      }),
    )
    .catch((error) => {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.cache.write-revision", error, { request });
      return undefined;
    });
  return value;
}

export async function cachedPublicPage(
  request: Request,
  cache: Cache | undefined,
  build: string,
  render: () => Promise<Response>,
  waitUntil: (promise: Promise<unknown>) => void,
  now = Date.now(),
  db?: D1Database,
  revisionTtlMs = 0,
  measure: PageMeasure = unmeasured,
) {
  const renderForeground = () => measure("render", render);
  if (!cache || !publicPageCacheEligible(request, Boolean(db))) {
    const response = await renderForeground();
    const url = new URL(request.url);
    if (anonymousPageRequest(request) || !revisionedPath(rscPage(url) ?? url.pathname))
      return response;
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  let revision: string | undefined;
  if (db) {
    try {
      revision = await rememberedRevision(request, db, cache, revisionTtlMs, now, measure);
    } catch (error) {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.cache.revision", error, { request });
      return renderForeground();
    }
  }
  const key = publicPageKey(request, build, revision);
  const store = async (response: Response) => {
    if (!storable(response, request)) return false;
    const headers = new Headers(response.headers);
    headers.set("cache-control", `public, max-age=${KEEP_MS / 1000}`);
    headers.set(STORED_AT, String(Date.now()));
    await cache.put(key, new Response(response.body, { status: response.status, headers }));
    return true;
  };
  const hit = await measure("edge", () => cache.match(key)).catch((error) => {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.cache.read", error, { request });
    return undefined;
  });
  if (hit) {
    const age = now - Number(hit.headers.get(STORED_AT) ?? 0);
    if (Number.isFinite(age) && age >= 0 && age < KEEP_MS) {
      if (age >= FRESH_MS)
        waitUntil(
          render()
            .then(store)
            .catch((error) => {
              if (
                !request?.signal?.aborted &&
                (error as { name?: string } | null)?.name !== "AbortError"
              )
                logError("public.cache.refresh", error, { request });
              return false;
            }),
        );
      return deliver(hit, age >= FRESH_MS ? "stale" : "hit");
    }
  }
  const response = await renderForeground();
  if (!storable(response, request)) return response;
  const copy = response.clone();
  waitUntil(
    store(copy).catch((error) => {
      if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
        logError("public.cache.write", error, { request });
      return false;
    }),
  );
  return deliver(response, "miss");
}
