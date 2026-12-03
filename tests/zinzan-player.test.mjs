import assert from "node:assert/strict";
import test from "node:test";
import { dotAt } from "../app/watch/zinzan-moment.ts";

const moment = {
  start_ms: 1000,
  end_ms: 2000,
  track: [1000, 1300, 1600, 1900].map((t_ms, index) => ({
    t_ms,
    x: index / 8,
    y: 0.25,
    w: 0.25,
    h: 0.5,
    visible: index !== 2,
  })),
};

test("tracked dots use the media clock after forward and backward seeks", () => {
  for (const time of [999, 2000, 1600, 1450]) assert.equal(dotAt(moment, time), null);
  assert.deepEqual(dotAt(moment, 1999), { x: 0.5, y: 0.5 });
  assert.deepEqual(dotAt(moment, 1150), { x: 0.1875, y: 0.5 });
  assert.deepEqual(dotAt(moment, 1000), { x: 0.125, y: 0.5 });
  assert.equal(dotAt({ ...moment, track: null }, 1500), null);
});

test("shared film surface exports enclose their fractional boxes in all 27 approved frames", async () => {
  const { readFile, readdir } = await import("node:fs/promises");
  const { frameTree } = await import("../app/figma-layouts/bind.ts");
  const { bindFilmSurfaces } = await import("../app/watch/films/[itemId]/film-surfaces.ts");
  const directory = "app/figma-layouts/data";
  const layouts = (await readdir(directory)).filter((file) =>
    file.startsWith("watch--films--_itemId--zinzan-"),
  );
  assert.equal(layouts.length, 9);
  for (const file of layouts) {
    const layout = JSON.parse(await readFile(`${directory}/${file}`, "utf8"));
    for (const device of ["phone", "desktop", "tv"]) {
      const bindings = new Map();
      bindFilmSurfaces(frameTree(layout[device]), device, (node, { surfaceAsset, symbolAsset }) => {
        assert.ok(node, file);
        if (surfaceAsset || symbolAsset) bindings.set(node, surfaceAsset ?? symbolAsset);
      });
      assert.equal(bindings.size, device === "phone" ? 23 : 17);
      if (device === "phone") {
        const brands = [...bindings.values()].filter((url) => url.includes("/nav-brands"));
        const alternate = ["age", "cart-error", "dealer-sent", "state-unavailable"].some(
          (state) => file.endsWith(`-zinzan-${state}.json`),
        );
        assert.deepEqual(brands, [
          `/figma-assets/player-surfaces/nav-brands${alternate ? "-204" : ""}.png`,
        ]);
      }
      for (const [{ box }, src] of bindings) {
        const png = await readFile(`public${src}`);
        const [x, y, width, height] = box.map((n) => Math.round(n * 64) / 64);
        assert.deepEqual(
          [png.readUInt32BE(16), png.readUInt32BE(20)],
          [Math.ceil(x + width) - Math.floor(x), Math.ceil(y + height) - Math.floor(y)],
          `${file} ${device} ${src}`,
        );
      }
    }
  }
});
