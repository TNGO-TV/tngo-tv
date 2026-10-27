import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

const valid = {
  name: "Sam Range", email: "Sam@Example.com", phone: "+1 555 0100", country: "United States",
  channels: ["advanced-skills", "skills-and-training"], experience: "Twelve years running range safety days.",
  credentials: "", certificationLinks: "https://example.com/cert", sampleVideoUrl: "https://example.com/video",
  socialLinks: "https://example.com/a https://example.com/b", agreed: "on",
};

async function fixture(odoo = {}) {
  const leads = new Map();
  let nextId = 100;
  const domain = await load("lib/domain/academy-layout.ts");
  const application = await load("lib/domain/academy-instructor-application.ts", domain);
  const createInstructorCrmLead = odoo.createInstructorCrmLead ?? (async (input) => {
    const leadId = ++nextId;
    leads.set(leadId, { ...input, leadId, stageName: "New Enquiry", description: "" });
    return { leadId, teamId: 10, partnerId: 50, backendUrl: `https://example.test/odoo/crm.lead/${leadId}` };
  });
  const findInstructorLeadById = odoo.findInstructorLeadById ?? (async (leadId) => {
    const row = leads.get(leadId);
    if (!row) return null;
    return { leadId, name: `Teach on TNGO — ${row.name}`, email: row.email, stageName: row.stageName, teamId: 10 };
  });
  const findInstructorLeadByEmail = odoo.findInstructorLeadByEmail ?? (async (email) => {
    for (const row of [...leads.values()].reverse()) {
      if (row.email.toLowerCase() === email.toLowerCase()) {
        return { leadId: row.leadId, name: `Teach on TNGO — ${row.name}`, email: row.email, stageName: row.stageName, teamId: 10 };
      }
    }
    return null;
  });
  const updateInstructorCrmOnboarding = odoo.updateInstructorCrmOnboarding ?? (async (leadId, input) => {
    const row = leads.get(leadId);
    if (!row) throw Object.assign(new Error("missing"), { code: "ODOO_CRM_LEAD_MISSING" });
    row.stageName = "Instructor Fit Review";
    row.onboarding = input;
    const payoutStatus = input.payoutCountry && input.payoutAccountHolder ? "test_pending" : "not_started";
    return { leadId, stageName: row.stageName, payoutStatus };
  });

  const service = await load("lib/server/academy-instructor-applications.ts", {
    ...application,
    env: {
      ODOO_TEST_COPY_API_KEY: "test-odoo-key-for-hmac-material-32b",
      ACADEMY_INSTRUCTOR_LEAD_TOKEN_SECRET: "unit-test-lead-token-secret",
    },
    createInstructorCrmLead,
    findInstructorLeadByEmail,
    findInstructorLeadById,
    updateInstructorCrmOnboarding,
    odooTestCopyConfigured: () => true,
    OdooTestCopyError: class OdooTestCopyError extends Error {
      constructor(code, message, status = 503) {
        super(message);
        this.code = code;
        this.status = status;
        this.name = "OdooTestCopyError";
      }
    },
  });
  return { service, leads, application };
}

test("Academy channels are the owner's five, in order, with no default", async () => {
  const domain = await load("lib/domain/academy-layout.ts");
  assert.deepEqual(domain.academyChannels.map((c) => c.slug), ["firearms-101", "skills-and-training", "gunsmith", "sport-shooting", "advanced-skills"]);
  for (const removed of ["academy", "range-day", "competition-shooting", "skills", "specialist-courses"]) assert.equal(domain.academyChannelBySlug(removed), null);
  assert.equal(domain.academyChannelPath("gunsmith"), "/academy/gunsmith");
});

test("instructor sign-up creates an Odoo Instructors lead and returns a signed lead token (no local DB)", async () => {
  const { service, leads } = await fixture();
  const file = new File([new Uint8Array(1024)], "cert one.pdf", { type: "application/pdf" });
  const result = await service.createInstructorApplication(valid, [file], null);
  assert.equal(result.status, "submitted");
  assert.match(result.id, /^odoo_lead_\d+$/);
  assert.equal(typeof result.leadToken, "string");
  assert.ok(result.leadToken.split(".").length === 3);
  assert.equal(leads.size, 1);
  const lead = [...leads.values()][0];
  assert.equal(lead.email, "sam@example.com");
  assert.deepEqual(lead.channels, ["skills-and-training", "advanced-skills"]);

  for (const [field, patch] of [["channels", { channels: ["reloading"] }], ["agreed", { agreed: "" }], ["email", { email: "nope" }], ["sampleVideoUrl", { sampleVideoUrl: "javascript:alert(1)" }]]) {
    await assert.rejects(() => service.createInstructorApplication({ ...valid, ...patch }, [], null), (e) => e.field === field);
  }
  await assert.rejects(() => service.createInstructorApplication(valid, [new File(["x"], "a.exe", { type: "application/x-msdownload" })], null), (e) => e.field === "certificationFiles");
});

test("sign-up fails when Odoo is not configured (no local fallback)", async () => {
  const domain = await load("lib/domain/academy-layout.ts");
  const application = await load("lib/domain/academy-instructor-application.ts", domain);
  const service = await load("lib/server/academy-instructor-applications.ts", {
    ...application,
    env: {},
    odooTestCopyConfigured: () => false,
    createInstructorCrmLead: async () => { throw new Error("should not run"); },
    findInstructorLeadByEmail: async () => null,
    findInstructorLeadById: async () => null,
    updateInstructorCrmOnboarding: async () => { throw new Error("should not run"); },
    OdooTestCopyError: class OdooTestCopyError extends Error {},
  });
  await assert.rejects(() => service.createInstructorApplication(valid, [], null), (e) => e.field === "odoo");
});

test("onboarding updates the Odoo lead via lead token and keeps payouts as a test-mode stub", async () => {
  const { service } = await fixture();
  await assert.rejects(() => service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {}), (e) => e.field === "displayName" || e.field === "channels");
  const created = await service.createInstructorApplication(valid, [], null);
  const result = await service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {
    displayName: "Sam Range", bio: "Range officer and instructor.", channel: "advanced-skills", courseTitle: "Range basics",
    courseOutline: "Safety, setup and drills.", modules: ["Safety", "Setup", ""], payoutCountry: "US", payoutAccountHolder: "Sam Range",
    leadToken: created.leadToken,
  });
  assert.equal(result.status, "review");
  assert.equal(result.payoutStatus, "test_pending");
  assert.equal(result.leadId, created.leadId);
  assert.equal(result.stageName, "Instructor Fit Review");
  await assert.rejects(() => service.submitInstructorOnboarding("clerk:user_2", "other@example.com", {
    displayName: "Other", bio: "Someone else entirely.", channel: "advanced-skills", courseTitle: "Other", courseOutline: "Other outline text.",
  }), (e) => e.field === "application");
});

test("Teach on TNGO routes require same-origin posts and a signed-in account for onboarding", async () => {
  const [signup, onboarding, serviceSrc, journal] = await Promise.all([
    readFile(new URL("../app/api/academy/instructor-applications/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/academy/instructor-onboarding/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/server/academy-instructor-applications.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"),
  ]);
  assert.match(signup, /requireSameOrigin\(request\)/);
  assert.match(onboarding, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.doesNotMatch(signup + onboarding, /sk_live|STRIPE_SECRET/);
  assert.doesNotMatch(serviceSrc, /getD1|academy_instructor_applications/);
  assert.doesNotMatch(journal, /0076_academy_instructor_applications/);
  await assert.rejects(
    () => readFile(new URL("../drizzle/0076_academy_instructor_applications.sql", import.meta.url)),
    (e) => e && e.code === "ENOENT",
  );
});
