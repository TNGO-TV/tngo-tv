// Read-only check of TNGO News on one site (tngotv.com or tngo.tv): pages, feeds, CORS,
// the /news/latest redirect and search indexing. Nothing is signed in or changed.
// Usage: node news-check.mjs https://tngotv.com
import { chromium } from "playwright";

const SITE = new URL(process.argv[2] ?? "https://tngotv.com").origin;
if (!["https://tngotv.com", "https://tngo.tv"].includes(SITE)) throw new Error("Only tngotv.com or tngo.tv");
const LIVE = SITE === "https://tngo.tv";
const evidence = { site: SITE, checks: {}, problems: [] };
const problem = text => { evidence.problems.push(text); console.log("[news] PROBLEM", text); };
const get = (path, init = {}) => fetch(SITE + path, { redirect: "manual", ...init, signal: AbortSignal.timeout(30000) });

// Index page: loads, and is indexable only on the live site.
const index = await get("/news");
const indexHtml = await index.text();
const indexRobots = index.headers.get("x-robots-tag");
const metaRobots = indexHtml.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? null;
evidence.checks.index = { status: index.status, header: indexRobots, meta: metaRobots, canonical: indexHtml.match(/rel="canonical" href="([^"]+)"/)?.[1] };
if (index.status !== 200) problem(`/news returned ${index.status}`);
if (LIVE && (indexRobots || /noindex/.test(metaRobots ?? ""))) problem(`/news is not indexable on tngo.tv (header ${indexRobots}, meta ${metaRobots})`);
if (!LIVE && !/noindex/.test(indexRobots ?? "")) problem("test site /news must stay noindex");

// The rest of the site keeps its noindex header.
const watch = await get("/watch");
evidence.checks.watchRobots = watch.headers.get("x-robots-tag");
if (!/noindex/.test(evidence.checks.watchRobots ?? "")) problem("/watch lost its noindex header");

// Feeds.
const list = await get("/api/v1/news?limit=10", { headers: { origin: "https://customnation.co.za" } });
const items = await list.json().catch(() => null);
evidence.checks.list = { status: list.status, count: Array.isArray(items) ? items.length : null, cors: list.headers.get("access-control-allow-origin"), cache: list.headers.get("cache-control") };
if (list.status !== 200 || !Array.isArray(items)) problem(`/api/v1/news returned ${list.status}`);
if (evidence.checks.list.cors !== "https://customnation.co.za") problem("CORS not granted to customnation.co.za");
if (evidence.checks.list.cache !== "public, max-age=300") problem(`cache-control is ${evidence.checks.list.cache}`);
const foreign = await get("/api/v1/news", { headers: { origin: "https://example.com" } });
if (foreign.headers.get("access-control-allow-origin")) problem("CORS granted to an unknown origin");
const preflight = await get("/api/v1/news/latest", { method: "OPTIONS", headers: { origin: "https://shotbonus.com", "access-control-request-method": "GET" } });
evidence.checks.preflight = { status: preflight.status, methods: preflight.headers.get("access-control-allow-methods") };
if (preflight.headers.get("access-control-allow-origin") !== "https://shotbonus.com") problem("preflight not allowed for shotbonus.com");

const latest = await get("/api/v1/news/latest", { headers: { origin: "https://ammosync.com" } });
const latestBody = await latest.json().catch(() => null);
evidence.checks.latest = { status: latest.status, slug: latestBody?.slug ?? null, url: latestBody?.url ?? null, keys: latestBody ? Object.keys(latestBody).sort() : null };
if (latest.status === 200) {
  for (const key of ["slug", "headline", "blurb", "leadStory", "editionDate", "url", "image", "publishedAt"]) if (!(key in latestBody)) problem(`latest is missing ${key}`);
  if (!latestBody.url.startsWith("https://tngo.tv/news/")) problem("latest url is not the canonical tngo.tv page");
} else if (latest.status !== 404) problem(`/api/v1/news/latest returned ${latest.status}`);

const rss = await get("/news/rss.xml");
const rssText = await rss.text();
evidence.checks.rss = { status: rss.status, type: rss.headers.get("content-type"), items: (rssText.match(/<item>/g) ?? []).length };
if (rss.status !== 200 || !rssText.includes('<rss version="2.0"')) problem("RSS feed is not valid RSS 2.0");

const redirect = await get("/news/latest");
evidence.checks.redirect = { status: redirect.status, location: redirect.headers.get("location") };
if (redirect.status !== 302) problem(`/news/latest returned ${redirect.status}`);

// Article page, when one is published: canonical, JSON-LD and indexing.
if (latest.status === 200) {
  const article = await get(`/news/${latestBody.slug}`);
  const html = await article.text();
  evidence.checks.article = {
    status: article.status, header: article.headers.get("x-robots-tag"),
    canonical: html.match(/rel="canonical" href="([^"]+)"/)?.[1], jsonLd: html.includes('"@type":"NewsArticle"'),
    og: html.includes('property="og:image"'), sitemap: (await (await get("/sitemap.xml")).text()).includes(`/news/${latestBody.slug}`),
  };
  if (evidence.checks.article.canonical !== latestBody.url) problem("article canonical is not its tngo.tv URL");
  if (!evidence.checks.article.jsonLd) problem("article has no NewsArticle JSON-LD");
  if (!evidence.checks.article.sitemap) problem("article is missing from the sitemap");
}

// Screenshots for a person to look at.
const browser = await chromium.launch();
try {
  for (const [name, viewport] of [["desktop", { width: 1366, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const page = await browser.newPage({ viewport });
    await page.addInitScript(() => { try { sessionStorage.setItem("tngo-age-confirmed", "yes"); } catch {} });
    await page.goto(SITE + (latest.status === 200 ? `/news/${latestBody.slug}` : "/news"), { waitUntil: "networkidle", timeout: 60000 });
    await page.screenshot({ path: `news-${LIVE ? "live" : "test"}-${name}.png`, fullPage: false });
    await page.close();
  }
} finally { await browser.close(); }

evidence.result = evidence.problems.length ? "FAIL" : "PASS";
console.log("NEWS_CHECK_EVIDENCE " + JSON.stringify(evidence));
if (evidence.problems.length) process.exitCode = 1;
