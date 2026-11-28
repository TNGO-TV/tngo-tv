import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const bundle = await build({
  entryPoints: ["lib/domain/brand-film-groups.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { groupBrandFilms } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].text).toString("base64")
);
const film = (id, title, playbackStatus = "ready") => ({ id, title, playbackStatus });
test("Archon export variants share a card while every original remains selectable", () => {
  const rows = [
    film("a", "ARCHON HD 24P 30SEC"),
    film("b", "ARCHON HD 24P 60SEC"),
    film("c", "ARCHON INSTA 24P 60SEC"),
    film("d", "Control portrait3"),
    film("e", "Control Resize"),
    film("f", "Hero 25s"),
  ];
  const groups = groupBrandFilms("archon-firearms", rows);
  assert.equal(groups.length, 3);
  assert.deepEqual(
    groups.map((g) => g.title),
    ["Archon", "Control", "Hero 25s"],
  );
  assert.deepEqual(
    groups.flatMap((g) => g.variants),
    rows,
  );
});
test("unknown films, differently numbered episodes and other brands are not merged by title", () => {
  const rows = [
    film("a", "Control Resize"),
    film("b", "Control Resize"),
    film("c", "Journey Part 1"),
    film("d", "Journey Part 2"),
  ];
  assert.equal(groupBrandFilms("hardy-rifles", rows).length, 4);
  assert.equal(
    groupBrandFilms("archon-firearms", [film("a", "Other film"), film("b", "Other film")]).length,
    2,
  );
});
test("repeated IDs render once; an available version leads without changing version order", () => {
  const rows = [film("a", "Control portrait3", "preparing"), film("b", "Control Resize")];
  const groups = groupBrandFilms("archon-firearms", [...rows, rows[1]]);
  assert.equal(groups[0].primary.id, "b");
  assert.deepEqual(
    groups[0].variants.map((x) => x.id),
    ["a", "b"],
  );
});
test("explicit short-form classification never disappears behind a standard export family", () => {
  const rows = [
    film("wide", "ARCHON HD 24P 30SEC"),
    { ...film("vertical", "ARCHON INSTA 24P 60SEC"), shortForm: true },
    { ...film("vertical2", "ARCHON INSTA 24P 30SEC"), shortForm: true },
  ];
  const groups = groupBrandFilms("archon-firearms", rows);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].primary.id, "wide");
  assert.deepEqual(
    groups[1].variants.map((item) => item.id),
    ["vertical", "vertical2"],
  );
});
