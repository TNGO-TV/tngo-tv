// Read-only public smoke check of one site in a real browser: each page loads with
// HTTP 200 and no script errors. Nothing is signed in or submitted.
// Usage: node public-pages-check.mjs https://tngo.tv [baseline.json]
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
const SITE = new URL(process.argv[2] ?? "https://tngo.tv").origin;
if (!["https://tngotv.com", "https://tngo.tv"].includes(SITE)) throw new Error("tngotv.com or tngo.tv only");
const baseline = process.argv[3] ? JSON.parse(await readFile(process.argv[3], "utf8")).pages ?? {} : {};
const PAGES = ["/", "/brands", "/brands/pof-usa", "/brands/hardy-rifles", "/brands/archon-firearms", "/brands/grayboe-rifle-stocks",
  "/brand-channel-guide", "/creators", "/academy", "/shop", "/watch", "/advertise", "/enquire", "/sign-in", "/sign-up", "/legal/privacy", "/demo", "/demo/brand"];
const browser = await chromium.launch();
const pages = {}, problems = [];
try {
  for (const path of PAGES) {
    const page = await browser.newPage();
    const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 100)));
    const response = await page.goto(SITE + path, { waitUntil: "load", timeout: 45000 }).catch(e => ({ status: () => "error: " + e.message.slice(0, 60) }));
    await page.waitForTimeout(1500);
    pages[path] = { status: response?.status(), title: (await page.title().catch(() => "")).slice(0, 60), errors: errors.slice(0, 2) };
    const before = baseline[path];
    const ok = pages[path].status === 200 && errors.length === 0;
    const wasOk = before ? before.status === 200 && before.errors.length === 0 : true;
    if (!ok && wasOk) problems.push(`${path}: ${pages[path].status} ${errors[0] ?? ""}`);
    await page.close();
  }
} finally { await browser.close(); }
const result = { site: SITE, result: problems.length ? "FAIL" : "PASS", problems, pages };
console.log("PUBLIC_PAGES " + JSON.stringify(result));
if (problems.length) process.exitCode = 1;
