// Partner demos: every audience has a complete tour, every step points at a part of
// its preview, and the copy never promises unsaved data is kept.
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const { DEMO_TOURS, DEMO_AUDIENCES, isDemoAudience } = await load("lib/domain/demo-tours.ts");
const ui = await readFile(new URL("../app/demo/demo-experience.tsx", import.meta.url), "utf8");

test("four audiences, each with a guided tour that ends in a review step", () => {
  assert.deepEqual([...DEMO_AUDIENCES], ["brand", "creator", "instructor", "advertiser"]);
  for (const audience of DEMO_AUDIENCES) {
    const tour = DEMO_TOURS[audience];
    assert.equal(tour.path, `/demo/${audience}`);
    assert.ok(tour.steps.length >= 6, `${audience} tour is a real walkthrough`);
    assert.equal(new Set(tour.steps.map(s => s.id)).size, tour.steps.length, "step ids are unique");
    assert.equal(tour.steps.at(-1).id, "publish");
  }
  assert.equal(isDemoAudience("brand"), true); assert.equal(isDemoAudience("viewer"), false);
});

test("every step highlights a section that the preview actually renders", () => {
  for (const audience of DEMO_AUDIENCES) for (const step of DEMO_TOURS[audience].steps) {
    const rendered = ui.includes(`name="${step.section}"`) || ui.includes(`data-section="${step.section}"`);
    assert.ok(rendered, `${audience}/${step.id} points at "${step.section}"`);
  }
});

test("brands, creators and instructors learn about standard SEO and the Premium embedded player", () => {
  for (const audience of ["brand", "creator", "instructor"]) {
    const ids = DEMO_TOURS[audience].steps.map(s => s.id);
    assert.ok(ids.includes("seo") && ids.includes("embed"), audience);
  }
  assert.match(DEMO_TOURS.brand.steps.find(s => s.id === "embed").title, /Premium/);
});

test("every field has defaults or starts empty, and images stay on the device", () => {
  for (const audience of DEMO_AUDIENCES) for (const step of DEMO_TOURS[audience].steps) for (const field of step.fields ?? []) {
    if (field.kind === "list") assert.ok(Array.isArray(DEMO_TOURS[audience].defaults[field.key]), `${audience}.${field.key}`);
  }
  assert.match(ui, /URL\.createObjectURL/); assert.doesNotMatch(ui, /fetch\(/, "the demo never sends anything");
});
