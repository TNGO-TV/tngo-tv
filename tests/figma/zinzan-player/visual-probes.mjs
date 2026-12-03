import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { PNG } from "pngjs";

export async function captureFilmProbes(page, capture, directory) {
  const boxes = await page.locator(".zinzanDots [data-figma-node]").evaluateAll((layers) =>
    layers.map((layer) => {
      const box = layer.getBoundingClientRect();
      return [box.x + scrollX, box.y + scrollY, box.width, box.height];
    }),
  );
  assert.equal(boxes.length, 6);
  await writeFile(path.join(directory, "marker-boxes.json"), JSON.stringify(boxes));
  for (const [name, color] of Object.entries({
    neutral: "#2a2e2b",
    black: "#000",
    white: "#fff",
  })) {
    // Move only the decoded image out of the video box. Controls, clipping,
    // markers and panels remain painted by Chromium on the same paused frame.
    const style = `video.filmPlayerVideo { object-position: 100000px 100000px !important; background: ${color} !important }`;
    await writeFile(path.join(directory, name + ".png"), await capture(style));
  }
}

export async function saveInkProbes(directory, capture, observed, probes) {
  await writeFile(path.join(directory, "replayed.png"), await capture());
  const bound = observed.filter((node) => node.bound).map((node) => node.id);
  await writeFile(path.join(directory, "bound-text.json"), JSON.stringify(bound));
  for (const [name, pixels] of Object.entries(probes))
    await writeFile(path.join(directory, name + ".png"), PNG.sync.write(pixels));
}
