/** Pure editable-draft data. No network, persistence, HTML, or authorization. */
const SCHEMA_VERSION = 1;
const AUDIENCES = ["creator", "brand", "academy"];
const FIELD_LIMITS = {
  creator: { title: 160, synopsis: 2000 },
  brand: { title: 100, description: 5000 },
  academy: {
    title: 140,
    shortDescription: 240,
    description: 5000,
    outcomes: [20, 300],
    audience: 1200,
    prerequisites: 1200,
    essentials: 3000,
    recommendedTools: 3000,
  },
};

const creator = (id, label, summary, guidancePrompt, synopsis) => ({
  id,
  label,
  summary,
  audience: "creator",
  target: "operations-brief",
  guidancePrompt,
  fieldPrompts: { title: "Give the proposal a working title.", synopsis },
  sections: [],
});
const brand = (id, label, summary, guidancePrompt, description) => ({
  id,
  label,
  summary,
  audience: "brand",
  target: "operations-brief",
  guidancePrompt,
  fieldPrompts: { title: "Give the proposal a working title.", description },
  sections: [],
});
const academy = (id, label, summary, guidancePrompt, prompts, headings) => ({
  id,
  label,
  summary,
  audience: "academy",
  target: "academy-course",
  guidancePrompt,
  fieldPrompts: {
    title: "Name the learning experience; replace any working title before review.",
    shortDescription: "Explain what the learner will gain in one or two sentences.",
    description: prompts.description,
    outcomes: prompts.outcomes,
    audience: "Describe the intended learners and their starting level.",
    prerequisites: "List knowledge or preparation learners need before starting.",
    essentials: "List confirmed materials learners need, or explain that none are required.",
    recommendedTools: "Describe optional resources without implying a purchase is required.",
  },
  sections: headings.map((title) => ({ title, summary: "" })),
});

const REGISTRY = [
  creator(
    "creator-pitch",
    "Creator pitch",
    "Develop one programme idea and the support it needs.",
    "Privately record the creator, intended audience, format, language, production stage, available samples and help requested. Separate confirmed ownership from permissions still to resolve. Record the next discussion; a pitch grants no publication or distribution permission.",
    "Explain the idea, audience, format, production stage and proposed next step. Keep private rights evidence and personal contact details in the internal review workflow.",
  ),
  creator(
    "creator-series",
    "Series proposal",
    "Shape a series concept before developing its episodes.",
    "Privately outline the series premise, audience, proposed episode format, season structure, pilot availability, team and delivery assumptions. Leave unconfirmed timing, funding and distribution terms open. Episodes and media are added separately after review.",
    "Describe the series premise, audience, episode format and season arc. Distinguish proposed work from material that already exists.",
  ),
  creator(
    "creator-teaching",
    "Teaching partnership",
    "Develop a teaching proposal and its learner outcomes.",
    "Privately record relevant instructor experience, intended learners, outcomes, possible activities, accessibility needs and support requested. Review teaching-material permissions and partnership terms in the internal workflow. This brief neither approves an instructor nor creates a course.",
    "Outline the subject, intended learners, learning outcomes, proposed teaching format and support requested.",
  ),
  brand(
    "brand-sponsorship",
    "Sponsorship brief",
    "Clarify a sponsorship request before agreeing a placement.",
    "Privately record the organisation, objective, audience, regions and proposed support. Discuss possible deliverables, success measures, disclosures and unresolved terms. Do not imply a booked placement, accepted sponsor, approved budget or permission to publish.",
    "Describe the sponsorship objective, intended audience, proposed support and requested activity. Mark unconfirmed terms and next decisions clearly.",
  ),
  brand(
    "brand-campaign",
    "Brand campaign",
    "Plan a campaign brief without creating a distribution plan.",
    "Privately develop the objective, audience, message, desired audience action, possible formats and review responsibilities. Identify available assets and outstanding decisions. A campaign brief has no destinations, schedule, media selection or delivery authority.",
    "Describe the campaign objective, audience, message, possible deliverables and success measures. Keep proposed milestones distinct from confirmed commitments.",
  ),
  brand(
    "brand-resource",
    "Resource offer",
    "Assess a resource that could support a TNGo project.",
    "Privately describe the resource, intended use, availability, access conditions, support arrangements and commitments needing agreement. Check ownership, licences and limits on use before accepting the offer. This brief allocates no resource or benefit.",
    "Describe the offered resource, who it could help, availability, access conditions and the coordination questions still to resolve.",
  ),
  academy(
    "academy-programme",
    "Learning programme",
    "Outline a structured learning experience with four empty sections.",
    "Write learner-facing copy using confirmed facts. Use the proposed sections as an editable curriculum outline and add your own lessons separately. Keep rights evidence, review notes and regional release decisions in the internal workflow. Section creation does not establish readiness or authorize publication.",
    {
      description:
        "Explain the learning journey, covered topics, activities and available resources.",
      outcomes: "Write measurable skills learners should gain, one outcome per item.",
    },
    [
      "Outcomes and prerequisites",
      "Learning materials",
      "Practice and assessment",
      "Resources and next steps",
    ],
  ),
  academy(
    "academy-workshop",
    "Workshop preparation",
    "Prepare learners before, during and after a workshop.",
    "Write learner-facing preparation and follow-up guidance using confirmed facts. Add actual materials separately. This course outline does not schedule an event, invite attendees or create a live stream; arrangements and recording permissions need their own review.",
    {
      description:
        "Explain the workshop goals, preparation, activities and follow-up materials. Include dates or delivery arrangements only when confirmed.",
      outcomes: "List the skills or practical results learners should gain from the workshop.",
    },
    ["Before the workshop", "Workshop materials", "Activities", "Follow-up"],
  ),
  academy(
    "academy-resource",
    "Resource guide",
    "Organise a learner reference collection with four empty sections.",
    "Describe the guide's scope and intended readers. Add reviewed resources and references separately, and record maintenance responsibility in the internal workflow. Organise references within the course structure and review the learning order before publication.",
    {
      description:
        "Explain the guide's topics, how readers can use it and the types of references included.",
      outcomes:
        "List what readers should be able to find, understand or use after consulting the guide.",
    },
    ["Start here", "Topic guides", "Reference library", "Further resources"],
  ),
];

function deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
deepFreeze(REGISTRY);
const BY_ID = new Map(REGISTRY.map((template) => [template.id, template]));

export class StudioTemplateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "StudioTemplateError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new StudioTemplateError(code, message);
}
function templateFor(id) {
  if (typeof id !== "string" || !BY_ID.has(id)) {
    fail("UNKNOWN_TEMPLATE", "Choose a supported TNGo studio template.");
  }
  return BY_ID.get(id);
}
function ownDataKeys(value, code) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  ) {
    fail(code, "Expected a plain object.");
  }
  const keys = Reflect.ownKeys(value);
  if (
    keys.some(
      (key) =>
        typeof key !== "string" ||
        !Object.hasOwn(Object.getOwnPropertyDescriptor(value, key), "value"),
    )
  ) {
    fail(code, "Only plain named data fields are supported.");
  }
  return keys;
}
function emptyValues(audience) {
  return Object.fromEntries(
    Object.entries(FIELD_LIMITS[audience]).map(([field, limit]) => [
      field,
      Array.isArray(limit) ? [] : "",
    ]),
  );
}
function copyOutcomes(value, limit) {
  const invalid = () =>
    fail(
      "INVALID_DRAFT_VALUE",
      "Enter up to 20 non-empty learning outcomes of at most 300 characters each.",
    );
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > limit[0]
  )
    invalid();
  if (
    Reflect.ownKeys(value).some(
      (key) =>
        key !== "length" &&
        (typeof key !== "string" || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length),
    )
  )
    invalid();
  const copy = [];
  for (let index = 0; index < value.length; index++) {
    const item = Object.getOwnPropertyDescriptor(value, String(index));
    if (
      !item ||
      !Object.hasOwn(item, "value") ||
      typeof item.value !== "string" ||
      !item.value.trim() ||
      item.value.length > limit[1]
    )
      invalid();
    copy.push(item.value);
  }
  return copy;
}

/** Descriptors contain no form defaults. Returned lists and descriptors are frozen. */
export function listStudioTemplates(filter = {}) {
  const keys = ownDataKeys(filter, "INVALID_TEMPLATE_FILTER");
  if (
    keys.some((key) => key !== "audience") ||
    (Object.hasOwn(filter, "audience") && !AUDIENCES.includes(filter.audience))
  ) {
    fail("INVALID_TEMPLATE_FILTER", "Filter by creator, brand or academy.");
  }
  return deepFreeze(
    REGISTRY.filter((item) => !filter.audience || item.audience === filter.audience).map(
      ({ id, label, summary, audience, target }) => ({ id, label, summary, audience, target }),
    ),
  );
}

/** Every call returns independent editable data. Instructions never enter copy fields. */
export function createStudioTemplateDraft(id) {
  const template = templateFor(id);
  return {
    schemaVersion: SCHEMA_VERSION,
    templateId: template.id,
    audience: template.audience,
    target: template.target,
    defaultValues: emptyValues(template.audience),
    guidancePrompt: template.guidancePrompt,
    fieldPrompts: { ...template.fieldPrompts },
    sections: template.sections.map((section) => ({ ...section })),
  };
}

/**
 * Validate a partial set of editable copy fields, preserving text exactly.
 * Empty draft values are permitted. This is not server readiness, HTML
 * sanitization, authorization, or approval; the existing route must still validate.
 */
export function validateStudioTemplateValues(id, values) {
  const template = templateFor(id);
  const limits = FIELD_LIMITS[template.audience];
  const keys = ownDataKeys(values, "INVALID_DRAFT_FIELDS");
  if (keys.some((key) => !Object.hasOwn(limits, key))) {
    fail("INVALID_DRAFT_FIELDS", "The draft contains an unsupported field.");
  }
  const copy = {};
  for (const key of keys) {
    const value = values[key];
    const limit = limits[key];
    if (Array.isArray(limit)) {
      copy[key] = copyOutcomes(value, limit);
    } else {
      if (typeof value !== "string" || value.length > limit) {
        fail("INVALID_DRAFT_VALUE", `Enter text of at most ${limit} characters for ${key}.`);
      }
      copy[key] = value;
    }
  }
  return copy;
}

/** Merge only allowed copy fields, without overwriting an existing value. */
export function fillEmptyStudioTemplateFields(id, currentValues = {}) {
  const current = validateStudioTemplateValues(id, currentValues);
  return { ...createStudioTemplateDraft(id).defaultValues, ...current };
}
