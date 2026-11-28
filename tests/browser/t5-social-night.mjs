const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  ...(process.env.TNGO_CHROMIUM_PATH ? { executablePath: process.env.TNGO_CHROMIUM_PATH } : {}),
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const folder = "docs/testing/evidence/T5-A";
await mkdir(folder, { recursive: true });
const profile = {
  id: "viewer",
  name: "",
  type: "viewer",
  privacy: "public",
  onboarded: 1,
  interests_json: "[]",
};
const responses = {
  me: { profile, channels: [] },
  feed: { items: [] },
  stories: { stories: [] },
  profiles: { profiles: [] },
  "profiles/viewer": { profile, courses: [], items: [] },
  notifications: { notifications: [] },
  "comments/flare": { comments: [] },
  bunker: { items: [] },
  onboarding: { interests: [], selected: [], profiles: [] },
  settings: { privacy: "public", settings: {}, blocks: [], deletionReady: false },
};
responses["profiles/brand"] = {
  profile: { ...profile, id: "brand", type: "brand", verified: 1 },
  courses: [],
  items: [],
};
responses["profiles/creator"] = {
  profile: { ...profile, id: "creator", type: "creator" },
  courses: [],
  items: [],
};
responses["profiles/instructor"] = {
  profile: { ...profile, id: "instructor", type: "instructor" },
  courses: [],
  items: [],
};
responses["flares/flare"] = {
  flare: {
    id: "flare",
    profile_id: "viewer",
    name: "",
    created_at: "2026-10-27T00:00:00.000Z",
    images: [],
    caption: "",
    status: "published",
    hit: 0,
    miss: 0,
    flip: 0,
  },
};
responses["stories/story"] = {
  story: { id: "story", profile_id: "viewer", name: "", caption: "", poster: "", mine: null },
};
const pages = [
  ["feed", ""],
  ["create", "/create"],
  ["story-create", "/stories/create"],
  ["discover", "/discover"],
  ["profile", "/profiles/viewer"],
  ["notifications", "/notifications"],
  ["comments", "/comments/flare"],
  ["bunker", "/bunker"],
  ["onboarding", "/onboarding"],
  ["settings", "/settings"],
  ["brand-profile", "/profiles/brand"],
  ["creator-profile", "/profiles/creator"],
  ["instructor-profile", "/profiles/instructor"],
  ["flare-view", "/flares/flare"],
  ["story-view", "/stories/story"],
];
const checks = [];
try {
  for (const width of [390, 1440, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    const page = await context.newPage();
    await page.route("**/api/social/**", (route) => {
      const key = new URL(route.request().url()).pathname.slice("/api/social/".length);
      return route.fulfill({ json: responses[key] ?? { items: [], stories: [] } });
    });
    for (const [label, path] of pages) {
      await page.goto(
        (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4185") + "/social" + path,
        { waitUntil: "networkidle", timeout: 120000 },
      );
      await page.locator(".socialMain h1").waitFor();
      await page.screenshot({ path: `${folder}/${label}-${width}.png`, fullPage: true });
      checks.push({
        page: label,
        width,
        overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      });
    }
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    folder + "/screens.json",
    JSON.stringify(
      {
        boundary: "Offline intercepted API responses; no live-data or playback acceptance claimed",
        checks,
      },
      null,
      2,
    ),
  );
}
