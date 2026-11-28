import { runPublicFramework } from "./support/public-framework.mjs";
await runPublicFramework("CENTRAL-shared-presentation", async ({ contextFor, check }) => {
  const observations = [];
  for (const width of [1440, 390]) {
    const { context, page, visit } = await contextFor(width);
    await page.addInitScript(() => {
      window.finishMetrics = { lcp: 0, cls: 0 };
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.finishMetrics.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (!e.hadRecentInput) window.finishMetrics.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await visit("/");
    for (const path of [
      "/",
      "/manufacturers",
      "/manufacturers/hardy-rifles",
      "/watch",
      "/creators",
      "/shooting-sports",
    ]) {
      await visit(path); // warm route compilation; routing disables browser cache
      const samples = [];
      for (let sample = 0; sample < 2; sample++) {
        await visit(path);
        samples.push(
          await page.evaluate(() => {
            const n = performance.getEntriesByType("navigation")[0];
            const resources = performance.getEntriesByType("resource");
            return {
              ttfbMs: n.responseStart - n.requestStart,
              domContentLoadedMs: n.domContentLoadedEventEnd,
              lcpMs: window.finishMetrics.lcp,
              cls: window.finishMetrics.cls,
              resources: resources.length,
              transferBytes: resources.reduce((a, r) => a + r.transferSize, 0),
            };
          }),
        );
      }
      const normal = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
        noindex: document.querySelector('meta[name="robots"]')?.content,
      }));
      await page.evaluate(() => {
        const sizes = [...document.body.querySelectorAll("*")].map((n) => [
          n,
          getComputedStyle(n).fontSize,
          getComputedStyle(n).lineHeight,
        ]);
        for (const [n, font, line] of sizes) {
          n.style.fontSize = `${parseFloat(font) * 2}px`;
          if (line.endsWith("px")) n.style.lineHeight = `${parseFloat(line) * 2}px`;
        }
      });
      if (width === 390 && path === "/shooting-sports")
        await page
          .locator("#programming")
          .screenshot({ path: ".sites-runtime/public-framework/finish-sports-enlarged.png" });
      const enlarged = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
        overflow: [...document.querySelectorAll("main *")]
          .filter(
            (e) =>
              e.getBoundingClientRect().right > innerWidth + 1 &&
              getComputedStyle(e).position !== "absolute",
          )
          .slice(0, 6)
          .map((e) => ({
            tag: e.tagName,
            class: e.className,
            right: e.getBoundingClientRect().right,
          })),
      }));
      observations.push({ path, width, samples, normal, enlarged });
    }
    await visit("/watch");
    await page.getByRole("button", { name: "Play Carbon Hunter", exact: true }).click();
    await page.getByRole("button", { name: "Pause video", exact: true }).click();
    const controls = page.locator(".homePlayerControls");
    await controls.evaluate((e) => {
      const sizes = [e, ...e.querySelectorAll("*")].map((n) => [
        n,
        getComputedStyle(n).fontSize,
        getComputedStyle(n).lineHeight,
      ]);
      for (const [n, font, line] of sizes) {
        n.style.fontSize = `${parseFloat(font) * 2}px`;
        if (line.endsWith("px")) n.style.lineHeight = `${parseFloat(line) * 2}px`;
      }
    });
    const caption = page.getByRole("button", { name: "Hide English captions", exact: true });
    await caption.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    const focus = await caption.evaluate((e) => ({
      focused: e === document.activeElement,
      outline: getComputedStyle(e).outlineStyle,
      outlineWidth: getComputedStyle(e).outlineWidth,
      rect: e.getBoundingClientRect().toJSON(),
    }));
    const geometry = await controls.evaluate((e) => ({
      scroll: e.scrollWidth,
      width: e.clientWidth,
    }));
    check(
      `${width}: enlarged caption control keyboard focus visible and controls fit`,
      focus.focused &&
        focus.outline !== "none" &&
        focus.outlineWidth !== "0px" &&
        geometry.scroll <= geometry.width + 1,
      { focus, geometry },
    );
    if (width === 390)
      await controls.screenshot({
        path: ".sites-runtime/public-framework/finish-captions-enlarged.png",
      });
    await context.close();
  }
  check("Bounded local development measurements collected", observations.length === 12, {
    environment:
      "Local warmed Vinext dev, headless Chromium, cache disabled by route interception, no CPU/network throttling, two samples per route/width; not production Web Vitals or Lighthouse. Computed text and line heights doubled, not physical browser zoom.",
    observations,
  });
  check(
    "Normal layout widths and review noindex preserved",
    observations.every(
      (o) => o.normal.scroll <= o.width + 1 && o.normal.noindex?.includes("noindex"),
    ),
  );
  check(
    "Shooting Sports enlarged layout fits",
    observations
      .filter((o) => o.path === "/shooting-sports")
      .every((o) => o.enlarged.scroll <= o.width + 1),
  );
  check(
    "All enlarged pages fit",
    observations.every((o) => o.enlarged.scroll <= o.width + 1),
    {
      overflow: observations
        .filter((o) => o.enlarged.scroll > o.width + 1)
        .map((o) => ({ path: o.path, width: o.width, ...o.enlarged })),
    },
  );
});
