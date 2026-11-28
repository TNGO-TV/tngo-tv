// Uses the same geometry grid and pixel comparator as scripts/figma-check.mjs.
// Local principal fixture is explicit; it cannot establish hosted authentication.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";
import { flattenNodes, compareGeometry, frameViewport } from "../figma-check-core.mjs";
import { loadExportedReference } from "../figma-reference.mjs";
const info = JSON.parse(await readFile(".sites-runtime/social-browser/latest.json", "utf8"));
if (!info.principalFixture || info.port !== 4185)
  throw Error("Disposable principal fixture required");
const frame = { file: "GmK6DCo7cOCda91drHKmGT", node: "23:61", width: 390 };
const reference = await loadExportedReference(resolve(".sites-runtime/figma-references"), frame);
const viewport = frameViewport(reference.document.absoluteBoundingBox, frame.width);
const output = resolve(".sites-runtime/social-browser/visual-messages-phone");
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.TNGO_CHROMIUM_EXECUTABLE || "/usr/bin/chromium",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    colorScheme: "dark",
    locale: "en-ZA",
    timezoneId: "Africa/Johannesburg",
    serviceWorkers: "block",
    extraHTTPHeaders: {
      "oai-authenticated-user-email": "social-a@tngo.test",
      "oai-authenticated-user-id": "social-a",
    },
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4185/social/messages", { waitUntil: "networkidle" });
  const gate = page.getByRole("button", { name: /^I am 18 or older/ });
  if (await gate.isVisible()) await gate.click();
  await page.getByRole("heading", { name: "Messages", exact: true }).waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  });
  const actual = await page.locator("[data-figma-node]").evaluateAll((elements) =>
    elements.map((element) => {
      const b = element.getBoundingClientRect();
      return {
        id: element.getAttribute("data-figma-node"),
        x: b.x + scrollX,
        y: b.y + scrollY,
        width: b.width,
        height: b.height,
      };
    }),
  );
  const differences = compareGeometry(flattenNodes(reference.document), actual),
    actualPng = await page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
  const expected = PNG.sync.read(reference.png),
    built = PNG.sync.read(actualPng),
    width = Math.max(expected.width, built.width),
    height = Math.max(expected.height, built.height);
  const pad = (source) => {
    const out = new PNG({ width, height });
    for (let y = 0; y < source.height; y++)
      source.data.copy(out.data, y * width * 4, y * source.width * 4, (y + 1) * source.width * 4);
    return out;
  };
  const diff = new PNG({ width, height }),
    pixels = pixelmatch(pad(expected).data, pad(built).data, diff.data, width, height, {
      threshold: 0,
      includeAA: false,
    });
  const dimensionsDiffer = expected.width !== built.width || expected.height !== built.height;
  const report = {
    frame,
    scope: "Compiled local app with explicit principal fixture; connected Figma export",
    originalBuildSha256: info.originalBuildSha256,
    reference: reference.reference,
    rules: {
      geometryGrid: "1/64px; round Figma values, exact actual equality",
      pixelThreshold: 0,
      includeAA: false,
    },
    status: differences.length || pixels || dimensionsDiffer ? "FAIL" : "PASS",
    geometryDifferences: differences.length,
    pixels,
    dimensionsDiffer,
    expectedSize: [expected.width, expected.height],
    actualSize: [built.width, built.height],
    differences,
  };
  await writeFile(output + "/report.json", JSON.stringify(report, null, 2) + "\n");
  await writeFile(output + "/expected.png", reference.png);
  await writeFile(output + "/actual.png", actualPng);
  await writeFile(output + "/diff.png", PNG.sync.write(diff));
  console.log(
    JSON.stringify({
      status: report.status,
      geometryDifferences: differences.length,
      pixels,
      dimensionsDiffer,
      expectedSize: report.expectedSize,
      actualSize: report.actualSize,
    }),
  );
  if (report.status !== "PASS") process.exitCode = 1;
} finally {
  await browser.close();
}
