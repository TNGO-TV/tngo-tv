import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
const result = await build({
  entryPoints: ["lib/domain/brand-video-library.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { brandVideoShelves, brandPageShelves } = await import(
  "data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")
);
const film = (id, category = "general", selected = true, day = 1) => ({
  id,
  title: id,
  videoCategory: category,
  showOnChannel: selected,
  selectedAt: `2026-09-${String(day).padStart(2, "0")}T12:00:00Z`,
  playbackStatus: "ready",
});
const group = (primary) => ({ primary, variants: [primary] });
test("each shelf independently holds up to three; overflow remains in the public library", () => {
  const items = [
    ...Array.from({ length: 4 }, (_, i) => film("feature" + i, "general", true, i + 1)),
    ...Array.from({ length: 4 }, (_, i) => film("instruction" + i, "instructional", true, i + 1)),
    film("old", "general", false),
  ];
  const s = brandVideoShelves(items.map(group));
  assert.equal(s.featured.length, 3);
  assert.equal(s.instructional.length, 3);
  assert.deepEqual(
    new Set(s.library.map((v) => v.id)),
    new Set(["feature0", "instruction0", "old"]),
  );
  assert.equal(new Set([...s.featured, ...s.instructional, ...s.library].map((v) => v.id)).size, 9);
});
test("no instructional choices produce no instructional shelf; category alone does not feature a video", () => {
  const s = brandVideoShelves(
    [film("manual", "instructional", false), film("featured")].map(group),
  );
  assert.equal(s.instructional.length, 0);
  assert.equal(s.library[0].id, "manual");
  assert.equal(s.featured[0].id, "featured");
});
test("unready selection stays out of featured positions", () => {
  const pending = { ...film("pending"), playbackStatus: "preparing" };
  const s = brandVideoShelves([group(pending)]);
  assert.equal(s.featured.length, 0);
  assert.equal(s.library[0].id, "pending");
});
test("selected export versions appear once and play the chosen version", () => {
  const primary = film("original", "general", false),
    selected = film("portrait", "instructional", true, 3),
    older = film("short", "general", true, 2);
  const s = brandVideoShelves([{ primary, variants: [primary, selected, older] }]);
  assert.equal(s.instructional[0].id, "portrait");
  assert.equal(s.featured.length, 0);
  assert.equal(s.library.length, 0);
});
test("ties are deterministic and input groups remain unchanged", () => {
  const input = [group(film("b")), group(film("a"))],
    copy = structuredClone(input);
  assert.deepEqual(
    brandVideoShelves(input).featured.map((v) => v.id),
    ["a", "b"],
  );
  assert.deepEqual(input, copy);
});

test("reviewed launch cards only resolve public ready films, customer stories are unique and independent", () => {
  const a = film("a", "general", false),
    variant = { ...a, id: "a-version" },
    b = film("b", "general", false),
    pending = { ...film("pending"), playbackStatus: "preparing" };
  const groups = [{ primary: a, variants: [a, variant] }, group(b), group(pending)];
  const s = brandPageShelves(groups, ["private", "pending", "a", "a-version", "b"], ["a-version"]);
  assert.deepEqual(
    s.experiences.map((v) => v.id),
    ["a-version"],
  );
  assert.deepEqual(
    s.featured.map((v) => v.id),
    ["b"],
  );
  assert.equal(s.instructional.length, 0);
  assert.deepEqual(brandPageShelves(groups, [], ["private"]).experiences, []);
});

test("clearing studio selections never restores the initial launch picks", () => {
  const managed = { ...film("removed", "general", false), selectionVersion: 2 };
  assert.deepEqual(brandPageShelves([group(managed)], ["removed"]).featured, []);
});

test("Product placements are independent and Premium supports twelve of each", () => {
  const items = [
    ...Array.from({ length: 13 }, (_, i) => film("feature" + i, "general", true, i + 1)),
    ...Array.from({ length: 13 }, (_, i) => film("product" + i, "product", true, i + 1)),
    ...Array.from({ length: 4 }, (_, i) => film("lesson" + i, "instructional", true, i + 1)),
  ];
  const before = structuredClone(items),
    standard = brandVideoShelves(items.map(group));
  assert.equal(standard.featured.length, 3);
  assert.equal(standard.product.length, 3);
  const premium = brandPageShelves(items.map(group), [], [], {
    featuredLimit: 12,
    productLimit: 12,
  });
  assert.equal(premium.featured.length, 12);
  assert.equal(premium.product.length, 12);
  assert.equal(premium.instructional.length, 3);
  assert.equal(premium.library.length, 3);
  assert.deepEqual(items, before);
  for (const invalid of [0, -1, 13, 100, "12", NaN])
    assert.equal(
      brandVideoShelves(items.map(group), { featuredLimit: invalid, productLimit: invalid }).product
        .length,
      3,
    );
});
test("customer stories do not duplicate Product selections and unready films cannot take Premium places", () => {
  const selected = { ...film("product", "product"), selectionVersion: 1 },
    pending = { ...film("pending", "product"), playbackStatus: "preparing" };
  const result = brandPageShelves([group(selected), group(pending)], [], ["product"], {
    featuredLimit: 12,
    productLimit: 12,
  });
  assert.deepEqual(
    result.experiences.map((item) => item.id),
    ["product"],
  );
  assert.deepEqual(result.product, []);
  assert.deepEqual(
    result.library.map((item) => item.id),
    ["pending"],
  );
});
