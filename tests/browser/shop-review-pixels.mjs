import { readFile, writeFile, mkdir } from "node:fs/promises";
import { PNG } from "pngjs";
import pixelmatch from "../../.sites-runtime/pixel-tools/node_modules/pixelmatch/index.js";
const evidence = "docs/testing/evidence/BUILDER-A-SHOP";
const reference = process.env.TNGO_SHOP_FIGMA_DIR;
if (!reference)
  throw Error("TNGO_SHOP_FIGMA_DIR must name the approved Figma PNG export directory");
const output = `${evidence}/review-corrections`;
await mkdir(output, { recursive: true });
const results = [];
for (const name of [
  "shop",
  "shop-product",
  "shop-cart",
  "shop-orders",
  "shop-orders-order",
  "account-orders",
])
  for (const width of [390, 1440, 1920]) {
    const figma = PNG.sync.read(await readFile(`${reference}/figma-${name}-${width}.png`));
    const site = PNG.sync.read(await readFile(`${evidence}/${name}-${width}.png`));
    const w = Math.max(figma.width, site.width),
      h = Math.max(figma.height, site.height);
    const canvas = (source) => {
      const target = new PNG({ width: w, height: h });
      target.data.fill(255);
      PNG.bitblt(source, target, 0, 0, source.width, source.height, 0, 0);
      return target;
    };
    const a = canvas(figma),
      b = canvas(site),
      diff = new PNG({ width: w, height: h });
    const differentPixels = pixelmatch(a.data, b.data, diff.data, w, h, {
      threshold: 0,
      includeAA: true,
    });
    await writeFile(`${output}/${name}-${width}-diff.png`, PNG.sync.write(diff));
    results.push({
      name,
      width,
      figma: { width: figma.width, height: figma.height },
      site: { width: site.width, height: site.height },
      differentPixels,
      threshold: 0,
      includeAA: true,
      passed: differentPixels === 0,
    });
  }
await writeFile(`${output}/pixel-results.json`, JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify(results));
