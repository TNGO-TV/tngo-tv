import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const sources = async (dir) => {
  const found = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true, recursive: true }))
    if (entry.isFile() && /\.tsx?$/.test(entry.name))
      found.push(`${entry.parentPath}/${entry.name}`);
  return Promise.all(found.map(async (file) => ({ file, text: await readFile(file, "utf8") })));
};

test("each page photo exists in both sizes, is named once in the code, and none is left over", async () => {
  const names = new Map();
  for (const { file, text } of await sources("app/"))
    if (text.includes("ui/photo-page"))
      for (const [, name] of text.matchAll(/\bname: "([a-z0-9-]+)",?\s+alt:/g))
        names.set(name, [...(names.get(name) ?? []), file]);
  assert.ok(names.size >= 7, "the page photos are found");
  for (const [name, files] of names) {
    assert.equal(files.length, 1, `${name} is used in ${files.join(", ")}`);
    for (const width of [960, 1920])
      await access(new URL(`public/pages/${name}-${width}.webp`, root));
  }
  const saved = new Set(
    (await readdir(new URL("public/pages/", root))).map((file) =>
      file.replace(/-(?:960|1920)\.webp$/, ""),
    ),
  );
  assert.deepEqual([...saved].sort(), [...names.keys()].sort());
});

test("pages with their own photos or type hold no blank media boxes", async () => {
  for (const file of [
    "app/advertise/page.tsx",
    "app/shooting-sports/page.tsx",
    "app/contact/page.tsx",
    "app/academy/academy-home-view.tsx",
    "app/academy/_ui/channel-page.tsx",
  ])
    assert.doesNotMatch(
      await readFile(new URL(file, root), "utf8"),
      /tv-neutral-box|<Placecard|SlotTag/,
      file,
    );
});
