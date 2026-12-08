// Brand and creator channel rows, rendered in a real browser with the real stylesheet.
// TNGO sets the card sizes, never the file: Film 16:9, Story 9:16, Flare 4:5, on one column
// grid. Uploads that are not exactly 1920x1080, 1080x1920 or 1080x1350 are rejected at upload;
// here even a wrong-sized file must not change its card.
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
        // The fifth file is off-spec: its card must still be TNGO's size.
        (n) => `<a class="channelTile" href="#">
          <img data-spec="${w / h}" src="${n === 5 ? svg(1000, 1000) : svg(w, h)}" width="${n === 5 ? 1000 : w}" height="${n === 5 ? 1000 : h}" alt="">
          ${kind === "flare" ? `<span class="channelFlareCaptionWrap"><span class="channelFlareCaption">Caption ${n}</span></span>` : `<h3>Title ${n}</h3><p>${label}</p>`}
        </a>`,
      )
      .join("")}</div></section>`;
const html = `<!doctype html><html><head><style>${css}</style></head>
  <body style="margin:0;background:#000;color:#fff"><main class="tv-container channelBody" style="padding:0 20px">
  ${row("film", 1920, 1080, "KelTec")}${row("story", 1080, 1920, "KelTec")}${row("flare", 1080, 1350, "KelTec")}
  </main></body></html>`;

test("Films, Stories and Flares use TNGO's fixed card sizes on one column grid", async (t) => {
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  for (const width of [390, 1024, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.setContent(html);
    const cards = await page.$$eval("img[data-spec]", (images) =>
      images.map((image) => {
        const box = image.getBoundingClientRect();
        return {
          row: image.closest("section").className,
          left: Math.round(box.left),
          width: box.width,
          height: box.height,
          spec: Number(image.dataset.spec),
          fit: getComputedStyle(image).objectFit,
        };
      }),
    );
    for (const card of cards) {
      assert.ok(
        Math.abs(card.width / card.height - card.spec) < 0.01,
        `${width}px ${card.row}: card ${card.width}x${card.height} is not TNGO's ${card.spec} card`,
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
