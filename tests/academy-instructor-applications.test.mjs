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
  commsTermsAccepted: true,
  commsTermsVersion: "2026-12-20",
};

// Instructor applications live in D1 (course_leads + academy_instructor_applications_d1,
// drizzle/0122_academy_d1_lead_intake.sql). The fixture runs the real service against the migrated schema.
async function fixture(t, options = {}) {
  const d1 = await d1Fixture(t);
  const domain = await load("lib/domain/academy-layout.ts");
  const application = await load("lib/domain/academy-instructor-application.ts", domain);
  const emails = [];
  const vaulted = [];
  const vault = await load("lib/server/executive-contact-vault.ts");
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
    ...vault,
    vaultExecutiveContact: async (_env, contact) => {
      const validated = vault.validateVaultContactInput(contact);
      vaulted.push(validated);
      if (options.vaultUnavailable) throw new vault.ExecutiveVaultError("VAULT_UNAVAILABLE", 503);
      return {
        vaulted: true,
        termsVersion: validated.termsVersion,
        consentedAt: validated.consentedAt,
      };
    },
    env,
    getD1: () => d1.db,
    notifyAcademyLead: leads.notifyAcademyLead,
    academyLeadRateLimit: leads.academyLeadRateLimit,
    sha256Hex: d1.sha256Hex,
  });
  return { service, application, raw: d1.raw, emails, objects, vaulted, sha256Hex: d1.sha256Hex };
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
  const result = await f.service.createInstructorApplication(valid, [pdf()], "trigger:user_1");
  assert.equal(result.status, "submitted");
  assert.match(result.id, /^lead_[0-9a-f-]{36}$/);
  assert.equal(result.leadId, result.id);
  assert.equal(typeof result.leadToken, "string");
  assert.ok(result.leadToken.length >= 64);
  const lead = f.raw.prepare("SELECT * FROM course_leads").get();
  assert.equal(lead.id, result.id);
  assert.equal(lead.kind, "instructor");
  assert.equal(lead.organization_id, "org_tngo");
  assert.equal(lead.email, "");
  assert.equal(lead.account_user_id, "trigger:user_1");
  assert.equal(lead.email_status, "sent");
  assert.equal(f.vaulted.length, 1);
  assert.equal(f.vaulted[0].email, "sam@example.com");
  assert.equal(f.vaulted[0].phoneNumber, "+15550100");
  assert.equal(f.vaulted[0].termsVersion, "2026-12-20");
  assert.deepEqual(f.emails, [{ id: result.id, kind: "instructor" }]);
  const stored = f.raw.prepare("SELECT * FROM academy_instructor_applications_d1").get();
  assert.equal(stored.claim_token_hash, await f.sha256Hex(result.leadToken));
  assert.ok(
    !JSON.stringify(stored).includes(result.leadToken),
    "raw claim token must not be stored",
  );
  assert.doesNotMatch(JSON.stringify([lead, stored]), /sam@example.com|555 0100|15550100/);
  assert.deepEqual(JSON.parse(stored.payload_json).channels, [
    "skills-and-training",
    "advanced-skills",
  ]);
  const attachments = JSON.parse(stored.attachments_json);
  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].name, "certification-1.pdf");
  assert.match(attachments[0].key, new RegExp(`^academy/applications/${result.id}/`));
  assert.deepEqual([...f.objects.keys()], [attachments[0].key]);

  for (const [field, patch] of [
    ["channels", { channels: ["reloading"] }],
    ["agreed", { agreed: "" }],
    ["email", { email: "nope" }],
    ["sampleVideoUrl", { sampleVideoUrl: "javascript:alert(1)" }],
  ]) {
    await assert.rejects(
      () => f.service.createInstructorApplication({ ...valid, ...patch }, [], "trigger:user_1"),
      (e) => e.field === field,
    );
  }
  await assert.rejects(
    () =>
      f.service.createInstructorApplication(
        valid,
        [new File(["x"], "a.exe", { type: "application/x-msdownload" })],
        "trigger:user_1",
      ),
    (e) => e.field === "certificationFiles",
  );
  // Declared type must match the file's magic bytes.
  await assert.rejects(
    () =>
      f.service.createInstructorApplication(
        valid,
        [new File([new Uint8Array(16)], "fake.pdf", { type: "application/pdf" })],
        "trigger:user_1",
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

test("sign-up intake is rate limited per verified account independent of contact changes", async (t) => {
  const f = await fixture(t);
  for (let i = 0; i < 10; i++)
    await f.service.createInstructorApplication(
      { ...valid, email: i % 2 ? "SAM@example.com" : "sam@example.com" },
      [],
      "trigger:user_1",
    );
  await assert.rejects(
    () => f.service.createInstructorApplication(valid, [], "trigger:user_1"),
    (e) => e.status === 429,
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM course_leads").get().n, 10);
  await assert.rejects(
    () =>
      f.service.createInstructorApplication(
        { ...valid, email: "other@example.com" },
        [],
        "trigger:user_1",
      ),
    (e) => e.status === 429,
  );
  await f.service.createInstructorApplication(
    { ...valid, email: "other@example.com" },
    [],
    "trigger:user_2",
  );
});

test("onboarding requires an explicit subject binding and records the onboarding details", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    () => f.service.submitInstructorOnboarding("trigger:user_1", "sam@example.com", {}),
    (e) => e.field === "displayName" || e.field === "channels",
  );
  const created = await f.service.createInstructorApplication(valid, [], "trigger:user_1");
  // Rehearse an existing pre-cutover unbound row; new submissions require a subject.
  f.raw.prepare("UPDATE course_leads SET account_user_id=NULL WHERE id=?").run(created.id);
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("trigger:user_1", "sam@example.com", {
        ...onboardingInput,
      }),
    (e) => e.field === "application",
    "unclaimed lead needs its token",
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("trigger:user_1", "sam@example.com", {
        ...onboardingInput,
        leadToken: "x".repeat(72),
      }),
    (e) => e.field === "application",
    "wrong token",
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("trigger:user_3", "intruder@example.com", {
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
    .run("trigger:user_1", created.leadId);
  const result = await f.service.submitInstructorOnboarding("trigger:user_1", "", {
    ...onboardingInput,
    leadToken: created.leadToken,
  });
  assert.equal(result.status, "review");
  assert.equal(result.payoutStatus, "details_received");
  assert.equal(result.leadId, created.leadId);
  assert.equal(result.stageName, "Review");
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM course_leads").get().account_user_id,
    "trigger:user_1",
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
        accountUserId: "trigger:user_1",
        email: "sam@example.com",
      })
    ).status,
    "review",
  );
  assert.equal(
    await f.service.findInstructorApplication({
      accountUserId: "trigger:user_2",
      email: "sam@example.com",
      leadToken: created.leadToken,
    }),
    null,
  );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("trigger:user_2", "other@example.com", {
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
    asCustomer("sam@example.com", "trigger:user_1", () => onboardingRoute.POST(onboard(origin)));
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

test("instructor contact vault requires an authenticated subject and explicit current consent before storage", async (t) => {
  const f = await fixture(t);
  for (const subject of [
    null,
    "",
    "trigger:bad@email.invalid",
    "trigger:",
    "clerk:user_retired",
    "trigger:" + "x".repeat(181),
  ])
    await assert.rejects(
      () => f.service.createInstructorApplication(valid, [], subject),
      (error) => error.field === "account",
    );
  for (const change of [
    { commsTermsAccepted: undefined },
    { commsTermsAccepted: false },
    { commsTermsAccepted: "true" },
    { commsTermsVersion: undefined },
    { commsTermsVersion: "old-version" },
  ])
    await assert.rejects(
      () =>
        f.service.createInstructorApplication(
          { ...valid, ...change },
          [pdf()],
          "trigger:instructor",
        ),
      (error) => error.field === "commsTermsAccepted",
    );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM course_leads").get().n, 0);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM academy_lead_rate_limits").get().n, 0);
  assert.equal(f.objects.size, 0);
  assert.equal(f.vaulted.length, 0);
});

test("vault failure leaves no operational application or attachment and never falls back to D1 contacts", async (t) => {
  const f = await fixture(t, { vaultUnavailable: true });
  await assert.rejects(
    () => f.service.createInstructorApplication(valid, [pdf()], "trigger:instructor"),
    (error) => error.code === "VAULT_UNAVAILABLE",
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM course_leads").get().n, 0);
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM academy_instructor_applications_d1").get().n,
    0,
  );
  assert.equal(f.objects.size, 0);
  assert.equal(f.emails.length, 0);
  assert.equal(f.vaulted.length, 1);
});

test("alternate contact fields and private filenames never reach operational review JSON", async (t) => {
  const f = await fixture(t);
  const result = await f.service.createInstructorApplication(
    {
      ...valid,
      accountUserId: "trigger:forged",
      sampleVideoUrl: "https://vimeo.com/123456789",
      alternateEmail: "alternate@privacy.invalid",
      alternatePhone: "+12025550124",
      contactDetails: { mail: "nested@privacy.invalid" },
    },
    [pdf("alternate@privacy.invalid-12025550124.pdf")],
    "trigger:verified-instructor",
  );
  const lead = f.raw.prepare("SELECT * FROM course_leads WHERE id=?").get(result.id);
  const application = f.raw
    .prepare("SELECT * FROM academy_instructor_applications_d1 WHERE lead_id=?")
    .get(result.id);
  assert.equal(lead.account_user_id, "trigger:verified-instructor");
  assert.equal(f.vaulted[0].accountUserId, "trigger:verified-instructor");
  assert.equal(f.vaulted[0].termsAccepted, true);
  assert.equal(f.vaulted[0].source, "web");
  assert.doesNotMatch(
    JSON.stringify([lead, application]),
    /sam@example|alternate@|nested@|12025550124|555 0100|forged/i,
  );
  assert.equal(JSON.parse(application.payload_json).experience, valid.experience);
  assert.equal(JSON.parse(application.payload_json).sampleVideoUrl, "https://vimeo.com/123456789");
  assert.equal(JSON.parse(application.attachments_json)[0].name, "certification-1.pdf");
  for (const change of [
    { experience: "Reach alternate@privacy.invalid for details" },
    { credentials: "Call +12025550124 for details" },
    { socialLinks: "https://example.invalid/?email=alternate%40privacy.invalid" },
    { sampleVideoUrl: "https://vimeo.com/123456789?phone=12025550124" },
    { sampleVideoUrl: "https://alternate%40privacy.invalid@vimeo.com/123456789" },
  ])
    await assert.rejects(
      () =>
        f.service.createInstructorApplication(
          { ...valid, ...change },
          [],
          "trigger:verified-instructor",
        ),
      (error) => /dedicated contact fields/.test(error.message),
    );
  await assert.rejects(
    () =>
      f.service.submitInstructorOnboarding("trigger:verified-instructor", "", {
        ...onboardingInput,
        bio: "Contact alternate@privacy.invalid for details",
      }),
    (error) => /dedicated contact fields/.test(error.message),
  );
  assert.equal(f.raw.prepare("SELECT count(*) n FROM course_leads").get().n, 1);
});

test("multipart intake never manufactures consent from the separate instructor-terms checkbox", async (t) => {
  const f = await fixture(t);
  for (const consent of [null, "false", "on", "true"]) {
    const form = new FormData();
    form.set("agreed", "on");
    form.set("commsTermsVersion", "2026-12-20");
    if (consent !== null) form.set("commsTermsAccepted", consent);
    const parsed = await f.service.readInstructorApplicationRequest(
      new Request("https://tngo.tv/api/academy/instructor-applications", {
        method: "POST",
        body: form,
      }),
    );
    assert.equal(parsed.fields.commsTermsAccepted, consent === "on" || consent === "true");
    assert.equal(parsed.fields.commsTermsVersion, "2026-12-20");
  }
});
