// Brand and creator channel rows, rendered in a real browser with the real stylesheet:
// Films (1920x1080), Stories (1080x1920) and Flares (1080x1350) share one column grid, and
// every card shows its media at the file's own shape, never cropped.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright/test";
import { launchBrowser } from "./support/browser.mjs";

const css = await readFile(new URL("../app/channels/channel-page.css", import.meta.url), "utf8");
const svg = (w, h) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#888"/></svg>`,
  );
const row = (kind, w, h, label) => `
  <section class="channelRow channelRow--${kind}"><header><h2>${kind}</h2></header>
    <div class="channelTrack">${[1, 2, 3, 4, 5]
      .map(
        (n) => `<a class="channelTile" href="#">
          <img data-media="${w}x${h}" src="${svg(w, h)}" width="${w}" height="${h}" alt="">
          ${kind === "flare" ? `<span class="channelFlareCaptionWrap"><span class="channelFlareCaption">Caption ${n}</span></span>` : `<h3>Title ${n}</h3><p>${label}</p>`}
        </a>`,
      )
      .join("")}</div></section>`;
const html = `<!doctype html><html><head><style>${css}</style></head>
  <body style="margin:0;background:#000;color:#fff"><main class="tv-container channelBody" style="padding:0 20px">
  ${row("film", 1920, 1080, "KelTec")}${row("story", 1080, 1920, "KelTec")}${row("flare", 1080, 1350, "KelTec")}
  </main></body></html>`;

test("Films, Stories and Flares share one column grid and keep each file's exact shape", async (t) => {
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  for (const width of [390, 1024, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.setContent(html);
    const cards = await page.$$eval("img[data-media]", (images) =>
      images.map((image) => {
        const box = image.getBoundingClientRect();
        const [w, h] = image.dataset.media.split("x").map(Number);
        return {
          row: image.closest("section").className,
          left: Math.round(box.left),
          width: box.width,
          height: box.height,
          media: w / h,
          fit: getComputedStyle(image).objectFit,
        };
      }),
    );
    for (const card of cards) {
      assert.ok(
        Math.abs(card.width / card.height - card.media) < 0.01,
        `${width}px ${card.row}: card ${card.width}x${card.height} does not match media ${card.media}`,
      );
      assert.notEqual(card.fit, "cover", `${width}px ${card.row}: media is cropped`);
    }
    const rows = [...new Set(cards.map((card) => card.row))];
    const first = (row) => cards.filter((card) => card.row === row);
    for (const row of rows.slice(1)) {
      assert.deepEqual(
        first(row).map((card) => [card.left, Math.round(card.width)]),
        first(rows[0]).map((card) => [card.left, Math.round(card.width)]),
        `${width}px: ${row} columns differ from ${rows[0]}`,
      );
    }
    await page.close();
  }
});
