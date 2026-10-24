import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const CHANNEL_TAGS = {
  "Firearms 101": "firearms-101",
  "Skills and Training": "skills-and-training",
  "Sport Shooting": "sport-shooting",
  Gunsmith: "gunsmith",
  "Advanced Skills": "advanced-skills",
};

async function loadMappers() {
  const file = "lib/server/odoo/mappers.ts";
  const source = await readFile(file, "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((node) => !ts.isImportDeclaration(node))
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = "__odoo_mappers_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = {
    env: { STRIPE_TEST_CHECKOUT_ENABLED: "true" },
    getAcademyOdooConfig: () => ({ channelTags: CHANNEL_TAGS }),
  };
  const js = ts.transpileModule(
    `const { env } = globalThis[${JSON.stringify(key)}];\n` +
      `const { getAcademyOdooConfig } = globalThis[${JSON.stringify(key)}];\n` +
      body,
    {
      fileName: file,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    },
  ).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}

test("parseOdooCourseId and courseId round-trip", async () => {
  const m = await loadMappers();
  assert.equal(m.parseOdooCourseId("odoo_12"), 12);
  assert.equal(m.parseOdooCourseId("course_12"), null);
  assert.equal(m.courseId(7), "odoo_7");
});

test("stripHtml removes markup", async () => {
  const m = await loadMappers();
  assert.equal(m.stripHtml("<p>Hello <b>world</b></p>"), "Hello world");
  assert.equal(m.stripHtml(null), "");
});

test("courseSlug prefers website_url leaf", async () => {
  const m = await loadMappers();
  assert.equal(m.courseSlug({ id: 2, website_url: "/slides/tngo-test-skills-and-training-2" }), "tngo-test-skills-and-training-2");
  assert.equal(m.courseSlug({ id: 9, website_url: "" }), "course-9");
});

test("channelSlugFromTags uses config map only", async () => {
  const m = await loadMappers();
  const tags = [
    { id: 1, name: "Skills and Training", group_id: [1, "Channel"] },
    { id: 2, name: "Other", group_id: [1, "Channel"] },
  ];
  assert.deepEqual(m.channelSlugFromTags([1], tags, CHANNEL_TAGS), { name: "Skills and Training", slug: "skills-and-training" });
  assert.deepEqual(m.channelSlugFromTags([2], tags, CHANNEL_TAGS), { name: "", slug: "" });
});

test("mapCourse maps paid enrol and channel tag", async () => {
  const m = await loadMappers();
  const channel = {
    id: 2,
    name: "TNGO Test — Skills and Training",
    description_short: "<p>Short</p>",
    description_html: "<p>Long</p>",
    enroll: "payment",
    is_published: true,
    tag_ids: [1],
    total_slides: 3,
    total_time: 45.2,
    product_id: [10, "Skills and Training"],
    user_id: false,
    website_url: "/slides/tngo-test-skills-and-training-2",
  };
  const tags = [{ id: 1, name: "Skills and Training", group_id: [1, "Channel"] }];
  const mapped = m.mapCourse(channel, tags, 4900);
  assert.equal(mapped.id, "odoo_2");
  assert.equal(mapped.accessModel, "paid");
  assert.equal(mapped.priceMinor, 4900);
  assert.equal(mapped.academyChannelSlug, "skills-and-training");
  assert.equal(mapped.instructorName, null);
  assert.equal(mapped.testCheckoutAvailable, true);
});

test("mapModules groups lessons under sections", async () => {
  const m = await loadMappers();
  const slides = [
    { id: 1, name: "Intro", is_category: true, sequence: 1, slide_category: "document", completion_time: 0, channel_id: [1, "c"], is_published: true },
    { id: 2, name: "Lesson A", is_category: false, sequence: 2, slide_category: "video", completion_time: 5, category_id: [1, "Intro"], channel_id: [1, "c"], is_published: true, x_mux_playback_id: "pb_1" },
  ];
  const modules = m.mapModules(slides);
  assert.equal(modules.length, 1);
  assert.equal(modules[0].lessons[0].muxPlaybackId, "pb_1");
  assert.equal(modules[0].lessons[0].id, "odoo_slide_2");
});

 test("removed Odoo tags do not assign a course to another channel", async () => {
  const m = await loadMappers();
  for (const name of ["Academy", "Range Day", "Competition Shooting", "Skills", "Specialist Courses"]) {
    assert.deepEqual(m.channelSlugFromTags([1], [{ id: 1, name, group_id: [1, "Channel"] }], CHANNEL_TAGS), { name: "", slug: "" });
  }
});
