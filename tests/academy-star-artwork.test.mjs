// The rating star (Icon/Star 127:124) on every Course card is 14 px, and its artwork sits inside it.
// Before the 1 Dec export the artwork was 24 px inside the 14 px icon, so the star was cropped.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";

const STAR = "127:124";
const pages = [
  "academy",
  "academy--library",
  "academy--firearms-101",
  "academy--gunsmith",
  "academy--skills-and-training",
  "academy--sport-shooting",
  "academy--advanced-skills",
  "academy--courses--_slug",
  "academy--purchase--_courseId",
  "academy--upcoming--_slug",
  "instructors--_slug",
];
const inside = (inner, outer) =>
  inner[0] >= outer[0] - 0.01 &&
  inner[1] >= outer[1] - 0.01 &&
  inner[0] + inner[2] <= outer[0] + outer[2] + 0.01 &&
  inner[1] + inner[3] <= outer[1] + outer[3] + 0.01;

test("every star is whole: its artwork and drawn vector stay inside the icon", async () => {
  let cardStars = 0;
  for (const page of pages) {
    const data = JSON.parse(await readFile(`app/figma-layouts/data/${page}.json`, "utf8"));
    for (const device of ["phone", "desktop", "tv"]) {
      const nodes = data[device].nodes;
      const byId = new Map(nodes.map((node) => [node.id, node]));
      const children = (id) => nodes.filter((node) => node.parent === id);
      const stars = nodes.filter((node) => node.component === STAR);
      assert.ok(stars.length > 0, `${page} ${device} carries the star`);
      for (const star of stars) {
        const where = `${page} ${device} ${star.id}`;
        const [artwork] = children(star.id);
        assert.deepEqual(artwork.box, star.box, `${where}: artwork frame matches the icon`);
        const [vector] = children(artwork.id);
        assert.ok(inside(vector.box, star.box), `${where}: vector inside the icon`);
        if (vector.vector) {
          const [file, left, top, width, height] = vector.vector;
          const drawn = [vector.box[0] + left, vector.box[1] + top, width, height];
          assert.ok(inside(drawn, star.box), `${where}: drawn star inside the icon`);
          await access(`public/figma-assets/${file}.svg`);
        }
        if (byId.get(byId.get(star.parent)?.parent)?.name === "Course card") {
          assert.equal(star.box[2], 14, `${where}: course tile star is 14 px wide`);
          assert.equal(star.box[3], 14, `${where}: course tile star is 14 px high`);
          cardStars++;
        }
      }
    }
  }
  assert.ok(cardStars > 0);
});

test("the course Play, Watch and Quiz artwork fits each resized instance at every width", async () => {
  const layouts = JSON.parse(
    await readFile("app/figma-layouts/data/academy--courses--_slug.json", "utf8"),
  );
  for (const device of ["phone", "desktop", "tv"]) {
    const { nodes } = layouts[device];
    for (const [name, size] of [
      ["Icon/Play", 18],
      ["Icon/Watch", 20],
      ["Icon/Quiz", 20],
    ]) {
      const icons = nodes.filter((n) => n.visible && n.name === name && n.box?.[2] === size);
      assert.ok(icons.length, `${device} ${name} is present`);
      for (const icon of icons) {
        const artwork = nodes.find((n) => n.parent === icon.id);
        assert.deepEqual(artwork.box, icon.box);
        const vectors = nodes.filter((n) => n.vector && n.id.startsWith("I" + icon.id + ";"));
        assert.ok(vectors.length, `${device} ${name} has artwork`);
        for (const vector of vectors) {
          const [file, left, top, width, height] = vector.vector;
          assert.ok(
            inside([vector.box[0] + left, vector.box[1] + top, width, height], icon.box),
            vector.id,
          );
          await access(`public/figma-assets/${file}.svg`);
        }
      }
    }
  }
});
