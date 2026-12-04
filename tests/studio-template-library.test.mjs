import assert from "node:assert/strict";
import test from "node:test";
import {
  StudioTemplateError,
  listStudioTemplates,
  createStudioTemplateDraft,
  validateStudioTemplateValues,
  fillEmptyStudioTemplateFields,
} from "../lib/domain/studio-templates/index.js";

const ids = [
  "creator-pitch",
  "creator-series",
  "creator-teaching",
  "brand-sponsorship",
  "brand-campaign",
  "brand-resource",
  "academy-programme",
  "academy-workshop",
  "academy-resource",
];
function hasCode(code) {
  return (error) => error instanceof StudioTemplateError && error.code === code;
}

test("nine distinct stable IDs expose three explicit audiences", () => {
  assert.deepEqual(
    listStudioTemplates().map((item) => item.id),
    ids,
  );
  for (const audience of ["creator", "brand", "academy"]) {
    const filtered = listStudioTemplates({ audience });
    assert.equal(filtered.length, 3);
    assert.ok(filtered.every((item) => item.audience === audience));
    assert.ok(
      filtered.every(
        (item) => item.target === (audience === "academy" ? "academy-course" : "operations-brief"),
      ),
    );
  }
});

test("lookup errors do not echo arbitrary input", () => {
  for (const id of ["", "unknown-secret-value", "__proto__", {}, 1, null, undefined]) {
    assert.throws(
      () => createStudioTemplateDraft(id),
      (error) =>
        hasCode("UNKNOWN_TEMPLATE")(error) && !error.message.includes("unknown-secret-value"),
    );
  }
});

test("filters fail closed rather than silently exposing another audience", () => {
  for (const filter of [
    null,
    [],
    { audience: "all" },
    { audience: undefined },
    { target: "academy-course" },
  ]) {
    assert.throws(() => listStudioTemplates(filter), hasCode("INVALID_TEMPLATE_FILTER"));
  }
});

test("descriptors cannot mutate future templates", () => {
  const listed = listStudioTemplates();
  assert.ok(Object.isFrozen(listed));
  assert.ok(Object.isFrozen(listed[0]));
  assert.throws(() => {
    listed[0].label = "changed";
  }, TypeError);
  assert.equal(listStudioTemplates()[0].label, "Creator pitch");
});

test("drafts are editable independent copies, including arrays and section objects", () => {
  const draft = createStudioTemplateDraft("academy-programme");
  draft.defaultValues.title = "A real title";
  draft.defaultValues.outcomes.push("A real outcome");
  draft.sections[0].title = "Changed heading";
  draft.fieldPrompts.title = "Changed prompt";
  const next = createStudioTemplateDraft("academy-programme");
  assert.equal(next.defaultValues.title, "");
  assert.deepEqual(next.defaultValues.outcomes, []);
  assert.equal(next.sections[0].title, "Outcomes and prerequisites");
  assert.notEqual(next.fieldPrompts.title, "Changed prompt");
});

test("every template starts without fabricated public copy or commercial state", () => {
  const forbidden =
    /(?:price|currency|status|publish|rights|accessModel|media|destination|classification|channelId|customer|instructor|scheduled|consent)/i;
  for (const id of ids) {
    const draft = createStudioTemplateDraft(id);
    assert.equal(draft.schemaVersion, 1);
    assert.ok(draft.guidancePrompt.length > 40);
    assert.deepEqual(
      Object.keys(draft.fieldPrompts).sort(),
      Object.keys(draft.defaultValues).sort(),
    );
    for (const [field, value] of Object.entries(draft.defaultValues)) {
      assert.ok(!forbidden.test(field), field);
      assert.deepEqual(value, field === "outcomes" ? [] : "");
      assert.ok(draft.fieldPrompts[field].length > 10);
    }
    assert.deepEqual(validateStudioTemplateValues(id, draft.defaultValues), draft.defaultValues);
  }
});

test("Academy modules provide four distinct empty headings without publication flags", () => {
  for (const id of ["academy-programme", "academy-workshop", "academy-resource"]) {
    const sections = createStudioTemplateDraft(id).sections;
    assert.equal(sections.length, 4);
    assert.equal(new Set(sections.map((section) => section.title)).size, 4);
    for (const section of sections) {
      assert.deepEqual(Object.keys(section).sort(), ["summary", "title"]);
      assert.ok(section.title.length >= 2 && section.title.length <= 140);
      assert.equal(section.summary, "");
      assert.ok(section.summary.length <= 600);
    }
  }
});

test("creator and brand briefs do not pretend to be courses or distribution plans", () => {
  for (const id of ids.slice(0, 6)) {
    const draft = createStudioTemplateDraft(id);
    assert.equal(draft.target, "operations-brief");
    assert.deepEqual(draft.sections, []);
    assert.deepEqual(
      Object.keys(draft.defaultValues).sort(),
      id.startsWith("creator-") ? ["synopsis", "title"] : ["description", "title"],
    );
  }
});

test("validation rejects unexpected ownership, media, approval and publication fields", () => {
  for (const field of [
    "status",
    "companyId",
    "websiteId",
    "priceMinor",
    "accessModel",
    "rightsConfirmed",
    "classification",
    "mediaId",
    "destinationIds",
    "sections",
    "templateId",
    "automaticPublish",
  ]) {
    assert.throws(
      () => validateStudioTemplateValues("academy-programme", { [field]: false }),
      hasCode("INVALID_DRAFT_FIELDS"),
    );
  }
  assert.throws(
    () => validateStudioTemplateValues("creator-pitch", { description: "Wrong surface" }),
    hasCode("INVALID_DRAFT_FIELDS"),
  );
});

test("validation rejects prototypes, symbols and accessors without executing getters", () => {
  const accessor = Object.defineProperty({}, "title", {
    get() {
      throw new Error("must not execute");
    },
  });
  for (const input of [
    Object.create({ title: "Inherited" }),
    [],
    null,
    accessor,
    { [Symbol("title")]: "text" },
    JSON.parse('{"__proto__":{"polluted":true}}'),
  ]) {
    assert.throws(
      () => validateStudioTemplateValues("creator-pitch", input),
      hasCode("INVALID_DRAFT_FIELDS"),
    );
  }
  assert.equal({}.polluted, undefined);
});

test("text limits match existing native copy fields and do not silently truncate", () => {
  const cases = [
    ["creator-pitch", "title", 160],
    ["creator-pitch", "synopsis", 2000],
    ["brand-campaign", "title", 100],
    ["brand-campaign", "description", 5000],
    ["academy-programme", "title", 140],
    ["academy-programme", "shortDescription", 240],
    ["academy-programme", "description", 5000],
    ["academy-programme", "audience", 1200],
    ["academy-programme", "prerequisites", 1200],
    ["academy-programme", "essentials", 3000],
    ["academy-programme", "recommendedTools", 3000],
  ];
  for (const [id, field, length] of cases) {
    assert.equal(
      validateStudioTemplateValues(id, { [field]: "x".repeat(length) })[field].length,
      length,
    );
    assert.throws(
      () => validateStudioTemplateValues(id, { [field]: "x".repeat(length + 1) }),
      hasCode("INVALID_DRAFT_VALUE"),
    );
    assert.throws(
      () => validateStudioTemplateValues(id, { [field]: 123 }),
      hasCode("INVALID_DRAFT_VALUE"),
    );
  }
});

test("learning outcomes enforce real bounded strings and do not invent completion", () => {
  const id = "academy-programme";
  assert.equal(
    validateStudioTemplateValues(id, { outcomes: Array(20).fill("x".repeat(300)) }).outcomes.length,
    20,
  );
  for (const outcomes of [
    Array(21).fill("Outcome"),
    ["x".repeat(301)],
    [" "],
    [3],
    new Array(2),
    "Outcome",
  ]) {
    assert.throws(
      () => validateStudioTemplateValues(id, { outcomes }),
      hasCode("INVALID_DRAFT_VALUE"),
    );
  }
  assert.deepEqual(validateStudioTemplateValues(id, { outcomes: [] }), { outcomes: [] });
});

test("outcome arrays reject accessors and custom iterators without executing them", () => {
  const accessor = Object.defineProperty(["Outcome"], "0", {
    get() {
      throw new Error("must not execute");
    },
  });
  const iterator = ["Outcome"];
  iterator[Symbol.iterator] = () => {
    throw new Error("must not iterate");
  };
  const extraField = ["Outcome"];
  extraField.status = "published";
  for (const outcomes of [accessor, iterator, extraField]) {
    assert.throws(
      () => validateStudioTemplateValues("academy-programme", { outcomes }),
      hasCode("INVALID_DRAFT_VALUE"),
    );
  }
});

test("existing edits survive template selection exactly and inputs are not mutated", () => {
  const current = {
    title: "  My title  ",
    outcomes: ["Explain the topic"],
    description: "Draft notes",
  };
  const before = structuredClone(current);
  const filled = fillEmptyStudioTemplateFields("academy-workshop", current);
  assert.equal(filled.title, current.title);
  assert.equal(filled.description, current.description);
  assert.deepEqual(filled.outcomes, current.outcomes);
  assert.equal(filled.shortDescription, "");
  filled.outcomes.push("Another outcome");
  assert.deepEqual(current, before);
});

test("switching templates does not import private prompts into publication fields", () => {
  for (const id of ids) {
    const draft = createStudioTemplateDraft(id);
    const filled = fillEmptyStudioTemplateFields(id);
    assert.deepEqual(filled, draft.defaultValues);
    assert.ok(!Object.values(filled).includes(draft.guidancePrompt));
    assert.ok(!Object.hasOwn(filled, "fieldPrompts"));
  }
});

test("library operations work with transport unavailable and never call fetch", () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw new Error("Unexpected transport");
  };
  try {
    for (const { id } of listStudioTemplates()) {
      const draft = createStudioTemplateDraft(id);
      validateStudioTemplateValues(id, draft.defaultValues);
      fillEmptyStudioTemplateFields(id, draft.defaultValues);
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});
