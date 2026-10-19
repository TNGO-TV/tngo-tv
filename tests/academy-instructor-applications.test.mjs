import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(await readFile(new URL("../drizzle/0076_academy_instructor_applications.sql", import.meta.url), "utf8"));
  const db = {
    prepare: (sql) => ({
      bind: (...args) => ({
        async first() { return raw.prepare(sql).get(...args) ?? null; },
        async all() { return { results: raw.prepare(sql).all(...args) }; },
        async run() { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
      }),
    }),
  };
  const puts = [];
  const bucket = { put: async (key, body, options) => { puts.push({ key, size: body.byteLength, type: options.httpMetadata.contentType }); } };
  const domain = await load("lib/domain/academy-layout.ts");
  const application = await load("lib/domain/academy-instructor-application.ts", domain);
  const service = await load("lib/server/academy-instructor-applications.ts", { getD1: () => db, getMediaBucket: () => bucket, ...application });
  return { raw, puts, application, service };
}

const valid = {
  name: "Sam Range", email: "Sam@Example.com", phone: "+1 555 0100", country: "United States",
  channels: ["skills", "range-day"], experience: "Twelve years running range safety days.",
  credentials: "", certificationLinks: "https://example.com/cert", sampleVideoUrl: "https://example.com/video",
  socialLinks: "https://example.com/a https://example.com/b", agreed: "on",
};

test("Academy channels are the owner's five, in order, with no default", async () => {
  const domain = await load("lib/domain/academy-layout.ts");
  assert.deepEqual(domain.academyChannels.map((c) => c.slug), ["firearms-101", "range-day", "competition-shooting", "gunsmith", "skills"]);
  assert.equal(domain.academyChannelBySlug("range-days"), null);
  assert.equal(domain.academyChannelPath("gunsmith"), "/academy/gunsmith");
});

test("instructor sign-up validates every field and stores a private application", async () => {
  const { raw, puts, service } = await fixture();
  const file = new File([new Uint8Array(1024)], "cert one.pdf", { type: "application/pdf" });
  const result = await service.createInstructorApplication(valid, [file], null, "2026-10-19T10:00:00Z");
  assert.equal(result.status, "submitted");
  const row = raw.prepare("SELECT * FROM academy_instructor_applications").get();
  assert.equal(row.email, "sam@example.com");
  assert.deepEqual(JSON.parse(row.channels_json), ["range-day", "skills"]);
  assert.deepEqual(JSON.parse(row.social_links_json), ["https://example.com/a", "https://example.com/b"]);
  assert.equal(puts.length, 1);
  assert.match(puts[0].key, /^academy\/instructor-applications\/iapp_[0-9a-f]{32}\/certification-1-cert-one\.pdf$/);

  for (const [field, patch] of [["channels", { channels: ["reloading"] }], ["agreed", { agreed: "" }], ["email", { email: "nope" }], ["sampleVideoUrl", { sampleVideoUrl: "javascript:alert(1)" }]]) {
    await assert.rejects(() => service.createInstructorApplication({ ...valid, ...patch }, [], null), (e) => e.field === field);
  }
  await assert.rejects(() => service.createInstructorApplication(valid, [new File(["x"], "a.exe", { type: "application/x-msdownload" })], null), (e) => e.field === "certificationFiles");
});

test("onboarding attaches to the signed-in account and keeps payouts as a test-mode stub", async () => {
  const { raw, service } = await fixture();
  await assert.rejects(() => service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {}), (e) => e.field === "displayName" || e.field === "channels");
  await service.createInstructorApplication(valid, [], null, "2026-10-19T10:00:00Z");
  const result = await service.submitInstructorOnboarding("clerk:user_1", "sam@example.com", {
    displayName: "Sam Range", bio: "Range officer and instructor.", channel: "skills", courseTitle: "Range basics",
    courseOutline: "Safety, setup and drills.", modules: ["Safety", "Setup", ""], payoutCountry: "US", payoutAccountHolder: "Sam Range",
  }, "2026-10-19T11:00:00Z");
  assert.equal(result.status, "review");
  assert.equal(result.payoutStatus, "test_pending");
  const row = raw.prepare("SELECT * FROM academy_instructor_applications").get();
  assert.equal(row.account_user_id, "clerk:user_1");
  assert.deepEqual(JSON.parse(row.onboarding_json).modules, ["Safety", "Setup"]);
  await assert.rejects(() => service.submitInstructorOnboarding("clerk:user_2", "other@example.com", { displayName: "Other", bio: "Someone else entirely.", channel: "skills", courseTitle: "Other", courseOutline: "Other outline text." }), (e) => e.field === "application");
});

test("Teach on TNGO routes require same-origin posts and a signed-in account for onboarding", async () => {
  const [signup, onboarding] = await Promise.all([
    readFile(new URL("../app/api/academy/instructor-applications/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/academy/instructor-onboarding/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(signup, /requireSameOrigin\(request\)/);
  assert.match(onboarding, /requireAcademyLearner\(request, \{ sameOrigin: true \}\)/);
  assert.doesNotMatch(signup + onboarding, /sk_live|STRIPE_SECRET/);
});
