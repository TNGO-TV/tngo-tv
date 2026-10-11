// Read-only browser check of the partner demos on the test site: every tour can be
// walked from first to last step, typing updates the live preview, the tour can be
// skipped, and the page fits a phone screen without sideways scrolling.
import { chromium } from "playwright";
const SITE = new URL(process.argv[2] ?? "https://tngotv.com").origin;
if (!["https://tngotv.com", "https://tngo.tv"].includes(SITE)) throw new Error("Demo checks run on tngotv.com or tngo.tv only");
const evidence = { site: SITE, demos: {}, problems: [] };
const problem = t => { evidence.problems.push(t); console.log("[demo] PROBLEM", t); };
const browser = await chromium.launch();
try {
  const hub = await browser.newPage();
  const r = await hub.goto(SITE + "/demo", { waitUntil: "domcontentloaded" });
  evidence.hub = { status: r?.status(), cards: await hub.locator(".demoHubCard").count() };
  if (r?.status() !== 200 || evidence.hub.cards !== 4) problem("demo hub " + JSON.stringify(evidence.hub));
  for (const audience of ["brand", "creator", "instructor", "advertiser"]) {
    for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage({ viewport });
      const errors = []; page.on("pageerror", e => errors.push(e.message.slice(0, 120)));
      const key = `${audience}@${viewport.width}`; const out = {}; evidence.demos[key] = out;
      const res = await page.goto(`${SITE}/demo/${audience}`, { waitUntil: "networkidle" });
      out.status = res?.status();
      if (res?.status() !== 200) { problem(`${key} returned ${res?.status()}`); await page.close(); continue; }
      const first = page.locator(".demoPanel input:not([type=file]):not([type=color]):not([type=radio])").first();
      await first.fill("Acme Test");
      out.previewShowsName = (await page.locator(".demoPreview").innerText()).includes("Acme Test");
      if (!out.previewShowsName) problem(`${key}: preview did not update`);
      let steps = 1;
      while (await page.getByRole("button", { name: "Next", exact: true }).count()) { await page.getByRole("button", { name: "Next", exact: true }).click(); steps++; if (steps > 20) break; }
      out.steps = steps;
      out.focusedSections = await page.locator(".demoFocus").count();
      await page.getByRole("button", { name: "Explore freely" }).click();
      out.exploreFields = await page.locator(".demoPanel .demoField").count();
      out.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (out.overflowX) problem(`${key}: sideways scrolling`);
      out.errors = errors;
      if (errors.length) problem(`${key}: page errors ${errors[0]}`);
      await page.close();
    }
  }
} finally { await browser.close(); }
evidence.result = evidence.problems.length ? "FAIL" : "PASS";
console.log("DEMO_CHECK_EVIDENCE " + JSON.stringify(evidence));
if (evidence.problems.length) process.exitCode = 1;
