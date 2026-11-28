// Read-only public check of the four founding brand channels on one site
// (tngo.tv). A real browser opens each brand page; the public media
// API is read; for every brand one film's playback descriptor is requested and its
// HLS manifest fetched, and the browser plays a few seconds of video.
// Nothing is signed in, submitted or changed. Usage: node founding-brands-site-check.mjs https://tngo.tv
import { chromium } from "playwright";

const SITE = new URL(process.argv[2] ?? "https://tngo.tv").origin;
if (!["https://tngo.tv"].includes(SITE)) throw new Error("Only tngo.tv");
const BRANDS = ["pof-usa", "hardy-rifles", "archon-firearms", "grayboe-rifle-stocks"];
const evidence = { site: SITE, brands: {}, problems: [] };
const problem = (text) => {
  evidence.problems.push(text);
  console.log("[check] PROBLEM", text);
};

const browser = await chromium.launch({ channel: "chrome" }); // real Chrome plays H.264 films
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
// Answer the age question the way a visitor does (stored for the session), so the player can be used.
await page.addInitScript(() => {
  try {
    sessionStorage.setItem("tngo-age-confirmed", "yes");
  } catch {}
});
const consoleErrors = [];
page.on("pageerror", (e) => consoleErrors.push(String(e.message).slice(0, 160)));
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning")
    consoleErrors.push(`${m.type()}: ${m.text().slice(0, 200)}`);
});
const videoNet = [];
page.on("response", (r) => {
  const u = r.url();
  if (
    (r.status() >= 400 || /stream\.mux\.com\/[^/]+\/rendition|\.m3u8/.test(u)) &&
    videoNet.length < 25
  )
    videoNet.push(`${r.status()} ${u.replace(/token=[^&]+/, "token=…").slice(0, 160)}`);
});
page.on("requestfailed", (r) => {
  const u = r.url();
  if (/mux|stream|playback/.test(u) && videoNet.length < 25)
    videoNet.push(
      `FAILED ${r.failure()?.errorText} ${u.replace(/token=[^&]+/, "token=…").slice(0, 140)}`,
    );
});
try {
  const home = await page.goto(SITE + "/", { waitUntil: "domcontentloaded" });
  evidence.home = { status: home?.status(), title: await page.title() };
  const brandsPage = await page.goto(SITE + "/brands", { waitUntil: "domcontentloaded" });
  evidence.brandsIndex = { status: brandsPage?.status() };
  if (brandsPage?.status() !== 200) problem(`/brands returned ${brandsPage?.status()}`);

  for (const slug of BRANDS) {
    const result = {};
    evidence.brands[slug] = result;
    const response = await page
      .goto(`${SITE}/brands/${slug}`, { waitUntil: "networkidle", timeout: 60000 })
      .catch((e) => {
        problem(`${slug}: page did not load (${e.message.slice(0, 80)})`);
        return null;
      });
    result.pageStatus = response?.status();
    if (response?.status() !== 200) {
      problem(`${slug}: page returned ${response?.status()}`);
      continue;
    }
    result.title = (await page.title()).slice(0, 80);
    await page.screenshot({ path: `brand-${slug}.png`, fullPage: false });

    const media = await page.evaluate(async (slug) => {
      const r = await fetch(`/api/v1/channels/${slug}/official-media`, { cache: "no-store" });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, slug);
    const items = media.body?.items ?? [];
    result.api = media.status;
    result.counts = media.body?.counts;
    const playable = items.filter(
      (i) => i.mediaKind === "video" && i.playbackStatus === "ready" && i.playbackEndpoint,
    );
    result.staticFilms = items.filter(
      (i) => i.mediaKind === "video" && i.playbackStatus === "ready" && !i.playbackEndpoint,
    ).length;
    result.playableFilms = playable.length;
    if (!playable.length) {
      problem(`${slug}: no playable films (${JSON.stringify(media.body?.counts)})`);
      continue;
    }

    const film = playable[0];
    const descriptor = await page.evaluate(async (endpoint) => {
      const r = await fetch(endpoint, { cache: "no-store" });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, film.playbackEndpoint);
    const manifestUrl = descriptor.body?.manifestUrl ?? "";
    result.provider = manifestUrl.startsWith("https://stream.mux.com/")
      ? "mux"
      : manifestUrl.includes("cloudflarestream.com")
        ? "cloudflare_stream"
        : "unknown";
    result.descriptorStatus = descriptor.status;
    if (descriptor.status !== 200 || !manifestUrl) {
      problem(
        `${slug}: playback descriptor ${descriptor.status} ${JSON.stringify(descriptor.body).slice(0, 120)}`,
      );
      continue;
    }
    const manifest = await fetch(manifestUrl, { signal: AbortSignal.timeout(20000) });
    const text = await manifest.text();
    result.manifest = {
      status: manifest.status,
      hls: text.startsWith("#EXTM3U"),
      renditions: (text.match(/#EXT-X-STREAM-INF/g) ?? []).length,
    };
    if (!result.manifest.hls) problem(`${slug}: manifest not HLS (${manifest.status})`);

    // Play it in the browser with hls.js-capable Chromium via a bare page on the same origin.
    const played = await Promise.race([
      new Promise((resolve) => setTimeout(() => resolve({ error: "timed out" }), 45000)),
      page
        .evaluate(async (url) => {
          const video = document.createElement("video");
          video.muted = true;
          document.body.append(video);
          if (!window.Hls) {
            await new Promise((resolve, reject) => {
              const s = document.createElement("script");
              s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.7.0/dist/hls.min.js";
              s.onload = resolve;
              s.onerror = reject;
              document.head.append(s);
            });
          }
          const hls = new window.Hls({ enableWorker: true });
          const errs = [];
          hls.on(window.Hls.Events.ERROR, (_e, d) => {
            if (errs.length < 4)
              errs.push(
                `${d.fatal ? "FATAL " : ""}${d.type}/${d.details}${d.error ? " " + String(d.error.message ?? d.error).slice(0, 80) : ""}${d.response ? " http" + d.response.code : ""}`,
              );
          });
          hls.on(window.Hls.Events.MEDIA_ATTACHED, () => hls.loadSource(url));
          hls.attachMedia(video);
          video.play().catch(() => {});
          const start = Date.now();
          while (video.currentTime < 2 && Date.now() - start < 20000)
            await new Promise((r) => setTimeout(r, 250));
          const out = {
            seconds: Math.round(video.currentTime * 10) / 10,
            width: video.videoWidth,
            height: video.videoHeight,
            errors: errs,
            mediaError: video.error ? `${video.error.code} ${video.error.message}` : null,
          };
          hls.destroy();
          video.remove();
          return out;
        }, manifestUrl)
        .catch((e) => ({ error: String(e.message).slice(0, 120) })),
    ]);
    result.played = played;

    // The real thing: press the site's own Play button and watch the TNGO player.
    await page
      .goto(`${SITE}/watch?channel=${slug}`, { waitUntil: "networkidle", timeout: 60000 })
      .catch(() => {});
    const play = page.locator('button[aria-label$="in the TNGO player"]').first();
    if (await play.count()) {
      await play.click();
      const sitePlayer = await page
        .waitForFunction(
          () => {
            const v = document.querySelector(".officialPlayerStage video");
            return v && v.currentTime > 2 ? true : null;
          },
          null,
          { timeout: 25000 },
        )
        .then(() => "playing")
        .catch(() => "not playing");
      const box = await page.evaluate(() => {
        const stage = document.querySelector(".officialPlayerStage"),
          dialog = document.querySelector(".officialPlayer"),
          v = stage?.querySelector("video");
        const r = stage?.getBoundingClientRect(),
          d = dialog?.getBoundingClientRect();
        return {
          video: v ? `${v.videoWidth}x${v.videoHeight}` : null,
          stage: r ? `${Math.round(r.width)}x${Math.round(r.height)}` : null,
          playerFitsScreen: d
            ? d.top >= 0 &&
              d.bottom <= innerHeight + 1 &&
              dialog.scrollHeight <= dialog.clientHeight + 1
            : null,
          seconds: v ? Math.round(v.currentTime) : 0,
        };
      });
      result.sitePlayer = { state: sitePlayer, ...box };
      await page.screenshot({ path: `player-live-${slug}.png` });
      if (sitePlayer !== "playing")
        problem(`${slug}: the site's player did not play (${JSON.stringify(box)})`);
      else if (box.playerFitsScreen === false)
        problem(`${slug}: the player does not fit the screen (${JSON.stringify(box)})`);
    } else problem(`${slug}: no Play button on the watch page`);
  }
} finally {
  evidence.pageErrors = consoleErrors.slice(0, 12);
  evidence.videoNetwork = videoNet;
  await browser.close();
}
evidence.result = evidence.problems.length ? "FAIL" : "PASS";
console.log("SITE_CHECK_EVIDENCE " + JSON.stringify(evidence));
if (evidence.problems.length) process.exitCode = 1;
