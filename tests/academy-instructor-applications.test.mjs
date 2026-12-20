import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const valid = {
  name: "Sam Range",
  email: "Sam@Example.com",
  phone: "+1 555 0100",
  country: "United States",
  channels: ["advanced-skills", "skills-and-training"],
  experience: "Twelve years running range safety days.",
  credentials: "",
  certificationLinks: "https://example.com/cert",
  sampleVideoUrl: "https://example.com/video",
  socialLinks: "https://example.com/a https://example.com/b",
  agreed: "on",
};

// Instructor applications live in D1 (course_leads + academy_instructor_applications_d1,
// drizzle/0122_academy_d1_lead_intake.sql). The fixture runs the real service against the migrated schema.
async function fixture(t) {
  const d1 = await d1Fixture(t);
  const domain = await load("lib/domain/academy-layout.ts");
  const application = await load("lib/domain/academy-instructor-application.ts", domain);
  const emails = [];
  const leads = await loadD1Module("lib/server/academy-d1-leads.ts", {
    ...d1.deps,
    ...d1.core,
    sha256Hex: d1.sha256Hex,
    academyLeadEmail: () => ({
      send: async (notice) => {
        emails.push({ ...notice });
        return true;
      },
    }),
  });
  const objects = new Map();
  const env = {
    BUCKET: {
      put: async (key, bytes, options) => {
        objects.set(key, { bytes, options });
      },
    },
  };
  const service = await load("lib/server/academy-instructor-applications.ts", {
    ...application,
    env,
    getD1: () => d1.db,
    notifyAcademyLead: leads.notifyAcademyLead,
    academyLeadRateLimit: leads.academyLeadRateLimit,
    sha256Hex: d1.sha256Hex,
  });
  return { service, application, raw: d1.raw, emails, objects, sha256Hex: d1.sha256Hex };
}
const pdf = (name = "cert one.pdf") =>
  new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...new Uint8Array(1019)])], name, {
    type: "application/pdf",
  });
const onboardingInput = {
  displayName: "Sam Range",
  bio: "Range officer and instructor.",
  channel: "advanced-skills",
  courseTitle: "Range basics",
  courseOutline: "Safety, setup and drills.",
  modules: ["Safety", "Setup", ""],
  payoutCountry: "US",
  payoutAccountHolder: "Sam Range",
};

test("Academy channels are the owner's five, in order, with no default", async () => {
  const domain = await load("lib/domain/academy-layout.ts");
  assert.deepEqual(
    domain.academyChannels.map((c) => c.slug),
    ["firearms-101", "skills-and-training", "gunsmith", "sport-shooting", "advanced-skills"],
  );
  for (const removed of [
    "academy",
    "range-day",
    "competition-shooting",
    "skills",
    "specialist-courses",
  ])
    assert.equal(domain.academyChannelBySlug(removed), null);
  assert.equal(domain.academyChannelPath("gunsmith"), "/academy/gunsmith");
});

test("instructor sign-up records a D1 instructor lead with a hashed claim token and private attachments", async (t) => {
  const f = await fixture(t);
  const result = await f.service.createInstructorApplication(valid, [pdf()], null);
  assert.equal(result.status, "submitted");
  assert.match(result.id, /^lead_[0-9a-f-]{36}$/);
  assert.equal(result.leadId, result.id);
  assert.equal(typeof result.leadToken, "string");
  assert.ok(result.leadToken.length >= 64);
  const lead = f.raw.prepare("SELECT * FROM course_leads").get();
  assert.equal(lead.id, result.id);
  assert.equal(lead.kind, "instructor");
  assert.equal(lead.organization_id, "org_tngo");
  assert.equal(lead.email, "sam@example.com");
  assert.equal(lead.account_user_id, null);
  assert.equal(lead.email_status, "sent");
  assert.deepEqual(f.emails, [{ id: result.id, kind: "instructor" }]);
  const stored = f.raw.prepare("SELECT * FROM academy_instructor_applications_d1").get();
  assert.equal(stored.claim_token_hash, await f.sha256Hex(result.leadToken));
  assert.ok(
    !JSON.stringify(stored).includes(result.leadToken),
    "raw claim token must not be stored",
  );
  assert.deepEqual(JSON.parse(stored.payload_json).channels, [
    "skills-and-training",
    "advanced-skills",
  ]);
  const attachments = JSON.parse(stored.attachments_json);
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].name, "cert-one.pdf");
  assert.match(attachments[0].key, new RegExp(`^academy/applications/${result.id}/`));
  assert.deepEqual([...f.objects.keys()], [attachments[0].key]);

  for (const [field, patch] of [
    ["channels", { channels: ["reloading"] }],
    ["agreed", { agreed: "" }],
    ["email", { email: "nope" }],
    ["sampleVideoUrl", { sampleVideoUrl: "javascript:alert(1)" }],
  ]) {
    await assert.rejects(
      () => f.service.createInstructorApplication({ ...valid, ...patch }, [], null),
      (e) => e.field === field,
    );
  }
  await assert.rejects(
    () =>
      f.service.createInstructorApplication(
        valid,
        [new File(["x"], "a.exe", { type: "application/x-msdownload" })],
        null,
      ),
    (e) => e.field === "certificationFiles",
  );
  // Declared type must match the file's magic bytes.
  await assert.rejects(
    () =>
      f.service.createInstructorApplication(
        valid,
        [new File([new Uint8Array(16)], "fake.pdf", { type: "application/pdf" })],
        null,
      ),
    (e) => e.field === "certificationFiles",
  );
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM course_leads").get().n,
    1,
    "rejected sign-ups leave no lead",
  );
  assert.equal(f.objects.size, 1, "rejected sign-ups store no files");
});

test("sign-up intake is rate limited per email", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 10; i++)
    await f.service.createInstructorApplication(
      { ...valid, email: i % 2 ? "SAM@example.com" : "sam@example.com" },
      [],
      null,
    );
  await assert.rejects(
    () => f.service.createInstructorApplication(valid, [], null),
    (e) => e.status === 429,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM course_leads").get().n, 10);
  await f.service.createInstructorApplication({ ...valid, email: "other@example.com" }, [], null);
});

test("onboarding requires an explicit subject binding and records the onboarding details", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    () => f.service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {}),
    (e) => e.field === "displayName" || e.field === "channels",
  );
  const created = await f.service.createInstructorApplication(valid, [], null);
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {
        ...onboardingInput,
      }),
    (e) => e.field === "application",
    "unclaimed lead needs its token",
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {
        ...onboardingInput,
        leadToken: "x".repeat(72),
      }),
    (e) => e.field === "application",
    "wrong token",
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("clerk:user_3", "intruder@example.com", {
        ...onboardingInput,
        leadToken: created.leadToken,
      }),
    (e) => e.field === "application",
    "a token and a matching contact are not an account binding",
  );
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM course_leads").get().account_user_id,
    null,
  );
  // Trusted operator mapping uses the exact record and verified subject; no contact join.
  f.raw
    .prepare("UPDATE course_leads SET account_user_id=? WHERE id=? AND account_user_id IS NULL")
    .run("clerk:user_1", created.leadId);
  const result = await f.service.submitInstructorOnboarding("clerk:user_1", "", {
    ...onboardingInput,
    leadToken: created.leadToken,
  });
  assert.equal(result.status, "review");
  assert.equal(result.payoutStatus, "details_received");
  assert.equal(result.leadId, created.leadId);
  assert.equal(result.stageName, "Review");
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM course_leads").get().account_user_id,
    "clerk:user_1",
  );
  const onboarding = JSON.parse(
    f.raw.prepare("SELECT onboarding_json FROM academy_instructor_applications_d1").get()
      .onboarding_json,
  );
  assert.deepEqual(onboarding.modules, ["Safety", "Setup"]);
  assert.equal(onboarding.payoutAccountHolder, "Sam Range");
  // Once claimed, the owning account no longer needs the token; other accounts still cannot reach it.
  assert.equal(
    (
      await f.service.findInstructorApplication({
        accountUserId: "clerk:user_1",
        email: "sam@example.com",
      })
    ).status,
    "review",
  );
  assert.equal(
    await f.service.findInstructorApplication({
      accountUserId: "clerk:user_2",
      email: "sam@example.com",
      leadToken: created.leadToken,
    }),
    null,
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("clerk:user_2", "other@example.com", {
        displayName: "Other",
        bio: "Someone else entirely.",
        channel: "advanced-skills",
        courseTitle: "Other",
        courseOutline: "Other outline text.",
      }),
    (e) => e.field === "application",
  );
});

test("Teach on TNGO routes require same-origin posts and a signed-in account for onboarding", async () => {
  const [signup, onboarding, serviceSrc, journal] = await Promise.all([
    readFile(
      new URL("../app/api/academy/instructor-applications/route.ts", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../app/api/academy/instructor-onboarding/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/server/academy-instructor-applications.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"),
  ]);
  assert.match(signup, /requireSameOrigin\(request\)/);
  assert.match(onboarding, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.doesNotMatch(signup + onboarding, /sk_live|STRIPE_SECRET/);
  // Applications live in D1; the pre-D1 local table must not return.
  assert.match(serviceSrc, /academy_instructor_applications_d1/);
  assert.doesNotMatch(journal, /0076_academy_instructor_applications/);
  await assert.rejects(
    () => readFile(new URL("../drizzle/0076_academy_instructor_applications.sql", import.meta.url)),
    (e) => e && e.code === "ENOENT",
  );

  // Behaviour: real same-origin / sign-in guards run before the service is touched.
  const requests = await load("lib/server/request.ts", {
    getCustomerContext,
    getD1: () => {
      throw new Error("no db");
    },
    sha256Hex: async () => "",
  });
  class InstructorApplicationError extends Error {
    constructor(field, message) {
      super(message);
      this.field = field;
    }
  }
  let created = 0,
    submitted = 0;
  const signupRoute = await load("app/api/academy/instructor-applications/route.ts", {
    ...requests,
    getCustomerContext,
    InstructorApplicationError,
    verifyTurnstile: async () => null, // Successful synthetic bot verification; failures have route tests.
    readInstructorApplicationRequest: async (request) => ({
      fields: await request.json(),
      files: [],
    }),
    createInstructorApplication: async () => {
      created++;
      return { id: "lead_x", status: "submitted" };
    },
  });
  const post = (origin, extra = {}) =>
    new Request("https://tngo.tv/api/academy/instructor-applications", {
      method: "POST",
      headers: { "content-type": "application/json", ...(origin ? { origin } : {}), ...extra },
      body: "{}",
    });
  assert.equal((await signupRoute.POST(post("https://evil.example"))).status, 403);
  assert.equal(
    (await signupRoute.POST(post(null))).status,
    403,
    "missing origin and fetch metadata is refused",
  );
  assert.equal(created, 0);
  assert.equal((await signupRoute.POST(post("https://tngo.tv"))).status, 201);
  assert.equal(created, 1);

  const learner = await load("lib/server/academy-learner.ts", {
    ...requests,
    getCustomerContext,
    BrandStudioInputError: Error,
    readBoundedJson: async () => ({}),
  });
  const onboardingRoute = await load("app/api/academy/instructor-onboarding/route.ts", {
    requireAcademyLearner: learner.requireAcademyLearner,
    apiError: requests.apiError,
    InstructorApplicationError,
    findInstructorApplication: async () => null,
    submitInstructorOnboarding: async () => {
      submitted++;
      return { status: "review" };
    },
  });
  const signedIn = (origin) =>
    asCustomer("sam@example.com", "clerk:user_1", () => onboardingRoute.POST(onboard(origin)));
  const onboard = (origin, headers = {}) =>
    new Request("https://tngo.tv/api/academy/instructor-onboarding", {
      method: "POST",
      headers: { "content-type": "application/json", ...(origin ? { origin } : {}), ...headers },
      body: "{}",
    });
  assert.equal(
    (await onboardingRoute.POST(onboard("https://tngo.tv"))).status,
    401,
    "signed-out onboarding is refused",
  );
  assert.equal(
    (await signedIn("https://evil.example")).status,
    403,
    "cross-origin onboarding is refused",
  );
  assert.equal(
    (await onboardingRoute.GET(new Request("https://tngo.tv/api/academy/instructor-onboarding")))
      .status,
    401,
  );
  assert.equal(submitted, 0);
  assert.equal((await signedIn("https://tngo.tv")).status, 200);
  assert.equal(submitted, 1);
});
