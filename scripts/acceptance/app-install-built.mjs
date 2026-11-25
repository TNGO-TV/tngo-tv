/** Actual built Worker behind loopback proxy. Only SW version and explicit fixture probes are substituted. */
import assert from "node:assert/strict";
import { preview } from "vite";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { chromium } = await import(
  pathToFileURL(
    process.env.TNGO_PLAYWRIGHT_MODULE ??
      "/tmp/tngo-browser-acceptance/node_modules/playwright/index.mjs",
  ).href
);
const built = await preview({preview:{host:"127.0.0.1",port:5197,strictPort:true}});
const root = "http://127.0.0.1:5198";
let version = 1,
  denyWatch = false;
const reports = [];
const check = (name, value, details) => {
  assert.ok(value, name);
  console.log(name);
  reports.push({ name, pass: true, ...(details ? { details } : {}) });
};
const proxy = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, root).pathname;
    if (path === "/__fixture/private") {
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "private, no-store",
      });
      res.end(JSON.stringify({ account: req.headers.cookie ?? "signed-out" }));
      return;
    }
    if (path === "/watch" && denyWatch) {
      res.writeHead(503, {
        "content-type": "text/html",
        "cache-control": "no-store",
      });
      res.end("<h1>Real server failure probe</h1>");
      return;
    }
    const response = await fetch(`http://127.0.0.1:5197${req.url}`, {
      redirect: "manual",
    });
    const headers = Object.fromEntries(response.headers);
    delete headers["content-encoding"];
    delete headers["content-length"];
    if (path === "/sw.js") {
      headers["cache-control"] = "no-store";
      res.writeHead(response.status, headers);
      res.end(
        (await response.text()).replace(
          "tngo-install-v1",
          `tngo-install-v${version}`,
        ),
      );
      return;
    }
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(502);
    res.end("Test upstream unavailable");
  }
});
await new Promise((resolve) => proxy.listen(5198, "127.0.0.1", resolve));
await mkdir(".sites-runtime/app-browser", { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--disable-dev-shm-usage"],
  env: {
    ...process.env,
    TMPDIR: `${process.cwd()}/.sites-runtime/app-browser`,
  },
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  serviceWorkers: "allow",
});
let page = await context.newPage();
page.on("pageerror", (error) => console.log("PAGE ERROR", error.message));
page.on("console", (message) => {
  if (message.type() === "error") console.log("BROWSER", message.text());
});
try {
  for (const path of [
    "/install",
    "/manifest.webmanifest",
    "/sw.js",
    "/offline",
    "/icons/install-192.png",
    "/icons/install-512.png",
    "/icons/maskable-512.png",
    "/icons/apple-touch-icon.png",
  ]) {
    const response = await context.request.get(root + path);
    check(`Built ${path}`, response.status() === 200, {
      mime: response.headers()["content-type"],
    });
  }
  for (const [path, mime] of [["/manifest.webmanifest", "manifest+json"], ["/sw.js", "javascript"], ["/offline", "text/html"], ["/icons/install-512.png", "image/png"]]) {
    const response = await context.request.get(root + path);
    check(`Built MIME ${path}`, response.headers()["content-type"].includes(mime));
  }
  const manifest = await (
    await context.request.get(root + "/manifest.webmanifest")
  ).json();
  check(
    "Stable install manifest",
    manifest.id === "/" &&
      manifest.scope === "/" &&
      manifest.icons.length === 3,
  );
  await page.goto(root + "/install");
  await page.evaluate(async () => {
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_,reject)=>setTimeout(()=>reject(Error('SW ready timed out')),20000))
    ]);
    if(registration.active?.state !== 'activated') await new Promise(resolve=>registration.active.addEventListener('statechange',resolve,{once:true}));
  });
  console.log('SW READY',page.url(),await page.evaluate(async()=>({registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,active:r.active?.state})),controller:navigator.serviceWorker.controller?.scriptURL})));
  await page.goto(root + '/install');
  console.log('SW AFTER NAV',page.url(),await page.evaluate(async()=>({registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({scope:r.scope,active:r.active?.state})),controller:navigator.serviceWorker.controller?.scriptURL})));
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  check("Real worker activates and controls subsequent navigation", true);
  await page
    .getByRole("heading", { name: "Install TNGO TV", exact: true })
    .waitFor();
  check(
    "Install page fits narrow width",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  check('Built install stylesheet loads', await page.locator('.installPage a').first().evaluate(element=>getComputedStyle(element).color)==='rgb(255, 215, 122)');
  const dimensions = await page.evaluate(async()=>{
    const sizes=[];
    for(const name of ['install-192','install-512','maskable-512','apple-touch-icon']){
      const icon=new Image();icon.src=`/icons/${name}.png`;await icon.decode();sizes.push([icon.naturalWidth,icon.naturalHeight]);
    }
    return sizes;
  });
  check('Built icons decode to required dimensions',JSON.stringify(dimensions)===JSON.stringify([[192,192],[512,512],[512,512],[180,180]]));
  await page.screenshot({
    path: "docs/app-readiness/evidence/web-install.png",
    fullPage: true,
  });
  for (const path of [
    "/watch",
    "/manufacturers",
    "/creators",
    "/shooting-sports",
  ]) {
    const response = await page.goto(root + path);
    check(`Built public route ${path}`, response.status() === 200);
  }
  await page.goto(root + "/install");
  const cacheEntries = () =>
    page.evaluate(async () => {
      const result = {};
      for (const key of await caches.keys()) {
        result[key] = (await (await caches.open(key)).keys()).map(
          (request) => new URL(request.url).pathname,
        );
      }
      return result;
    });
  const allow = [
    "/offline",
    "/icons/install-192.png",
    "/icons/install-512.png",
    "/icons/maskable-512.png",
    "/icons/apple-touch-icon.png",
  ];
  const privateReceipts = [];
  for (const account of ["account-a", "account-b", "signed-out"]) {
    await context.clearCookies();
    if (account !== "signed-out")
      await context.addCookies([
        { name: "fixture_account", value: account, url: root },
      ]);
    privateReceipts.push(
      await page.evaluate(async () => {
        const response = await fetch("/__fixture/private");
        return {
          cache: response.headers.get("cache-control"),
          data: await response.json(),
        };
      }),
    );
  }
  const entries = await cacheEntries();
  check(
    "Account-switch/logout probes do not enter Cache Storage",
    Object.values(entries).flat().length === 5 &&
      Object.values(entries)
        .flat()
        .every((path) => allow.includes(path)),
    {
      entries,
      privateReceipts,
      boundary: "Synthetic cookie accounts, not Clerk sign-in",
    },
  );
  await context.setOffline(true);
  await page.goto(root + "/watch");
  check(
    "Offline navigation shows generic page",
    await page.getByRole("heading", { name: "You’re offline" }).isVisible(),
  );
  const denied = await page.evaluate(async () => {
    try {
      await fetch("/__fixture/private");
      return false;
    } catch {
      return true;
    }
  });
  check("Offline private request cannot replay prior account data", denied);
  await context.setOffline(false);
  await page.getByRole("link", { name: "try the home page again" }).click();
  await page.waitForURL(root + "/");
  check(
    "Reconnect returns to network home",
    !(await page.content()).includes("<h1>You’re offline</h1>"),
  );
  denyWatch = true;
  const failure = await page.goto(root + "/watch");
  check(
    "Real 503 preserved, not disguised offline",
    failure.status() === 503 &&
      (await page
        .getByRole("heading", { name: "Real server failure probe" })
        .isVisible()),
  );
  denyWatch = false;
  await page.goto(root + "/install");
  await page.evaluate(() => {
    const input = document.createElement("input");
    input.id = "unsaved";
    input.value = "keep my draft";
    document.body.append(input);
    window.updateMarker = "original-window";
  });
  await page.evaluate(async()=>{
    const video=document.createElement('video');video.id='update-video';video.muted=true;video.loop=true;video.src='/tngo-system-test.mp4';document.body.append(video);await video.play();
  });
  const second = await context.newPage();
  await second.goto(root + "/install");
  await page.evaluate(async () => {
    await caches.open("unrelated-cache");
  });
  version = 2;
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.getRegistration()).update();
  });
  await page.waitForFunction(async () =>
    Boolean((await navigator.serviceWorker.getRegistration()).waiting),
  );
  check(
    "Update waits with two live windows and preserves draft",
    (await page.locator("#unsaved").inputValue()) === "keep my draft" &&
      (await page.evaluate(() => window.updateMarker === "original-window")),
  );
  await page.getByText("An update is ready.", { exact: false }).waitFor();
  check('Waiting worker preserves real test-video playback', await page.evaluate(()=>{const video=document.querySelector('#update-video');return !video.paused && video.readyState>=2;}));
  await second.close();
  check(
    "Closing one window does not force activation",
    await page.evaluate(async () =>
      Boolean((await navigator.serviceWorker.getRegistration()).waiting),
    ),
  );
  await page.close();
  page = await context.newPage();
  await page.goto(root + "/install");
  await page.waitForFunction(async () => {
    const names = await caches.keys();
    return (
      names.includes("tngo-install-v2") && !names.includes("tngo-install-v1")
    );
  });
  check(
    "Update activates after all controlled windows close; unrelated cache retained",
    (await page.evaluate(() => caches.keys())).includes("unrelated-cache"),
  );
  await context.setOffline(true);
  await page.goto(root + "/");
  check(
    "Upgrade retains generic offline cold navigation",
    await page.getByRole("heading", { name: "You’re offline" }).isVisible(),
  );
  await writeFile(
    "docs/app-readiness/evidence/web-built.json",
    JSON.stringify(
      {
        environment:
          "Linux desktop headless Chromium; built Worker; loopback proxy; real service worker; synthetic account probes",
        physical: false,
        browser: browser.version(),
        recordedAt: new Date().toISOString(),
        checks: reports,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`${reports.length} built worker/lifecycle checks passed`);
} finally {
  await browser.close();
  await new Promise((resolve) => proxy.close(resolve));
  built.httpServer.closeAllConnections();
  built.httpServer.close();
}

// Vite preview can retain workerd handles after closing its HTTP listener.
// Reached only after every assertion, evidence write and browser close succeeds.
process.exit(0);
