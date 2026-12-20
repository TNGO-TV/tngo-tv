import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { load, insert } from "./helpers/studios-fixture.mjs";
import { seedAcademyInstructor } from "./support/academy-commerce-fixture.mjs";
async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const name of (await readdir("drizzle")).filter((n) => /^\d.*\.sql$/.test(n)).sort())
    raw.exec(await readFile("drizzle/" + name, "utf8"));
  seedAcademyInstructor(raw);
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  // The public Academy reads D1 courses; the instructor's course is taught by the instructor channel.
  raw.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title,status,price_minor) VALUES('d1_stripe_paid_course','org_tngo','firearms-101','stripe_instructor_channel','stripe-paid-course','Stripe paid course','published',2500)",
  );
  class AcademyLearnerInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const deps = { getD1: () => db, AcademyLearnerInputError };
  const core = await load("lib/server/academy-d1.ts", deps);
  const { createAcademyAdapter } = await import("../lib/server/d1-academy-adapter/index.js");
  const academy = {
    ...(await load("lib/server/academy-public.ts", { ...deps, ...core })),
    ...(await load("lib/server/academy-source.ts", { ...core, createAcademyAdapter })),
  };
  const instructors = await load("lib/server/instructor-public-profiles.ts", {
    ...deps,
    ...academy,
  });
  return { raw, db, deps, academy, instructors, close: () => raw.close() };
}
test("Instructor public projection includes only verified teaching identity and this instructor's released courses", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const profile = await f.instructors.getPublishedInstructorProfile("stripe-instructor");
  assert.equal(profile.displayName, "Stripe Instructor");
  assert.equal(profile.profilePath, "/instructors/stripe-instructor");
  assert.deepEqual(
    profile.courses.map((c) => c.slug),
    ["stripe-paid-course"],
  );
  assert.equal(profile.courses[0].instructorPath, profile.profilePath);
  assert.doesNotMatch(
    JSON.stringify(profile),
    /user_email|credentials|biography|verification_evidence|verified_by|@tngo|storage_key|article_body/,
  );
  assert.deepEqual(
    await f.academy.listPublishedAcademyCoursesByInstructor("another-instructor"),
    [],
  );
  assert.equal(await f.instructors.getPublishedInstructorProfile("unknown"), null);
  assert.equal(await f.instructors.getPublishedInstructorProfile("../stripe-instructor"), null);
});
test("instructor suspension immediately hides the profile and course navigation", async () => {
  for (const mutation of [
    "UPDATE channel_studio_workspaces SET status='suspended',version=version+1 WHERE channel_id='stripe_instructor_channel'",
    "UPDATE channels SET publishing_status='draft',version=version+1 WHERE id='stripe_instructor_channel'",
    "UPDATE academy_instructor_profiles SET status='suspended',version=version+1 WHERE channel_id='stripe_instructor_channel'",
  ]) {
    const f = await fixture();
    try {
      f.raw.exec(mutation);
      assert.equal(await f.instructors.getPublishedInstructorProfile("stripe-instructor"), null);
      assert.deepEqual(
        await f.academy.listPublishedAcademyCoursesByInstructor("stripe-instructor"),
        [],
      );
      const course = await f.academy.getPublishedAcademyCourse("stripe-paid-course");
      assert.ok(!course?.instructorPath);
    } finally {
      f.close();
    }
  }
});
test("real owner instructor approval makes a reviewed public name/headline available without publishing a course", async (t) => {
  const f = await fixture();
  t.after(f.close);
  const id = "channel_instructor_public-acceptance-20261008";
  insert(f.raw, "channels", {
    id,
    organization_id: "org_tngo",
    slug: "new-teacher",
    name: "Private legal name",
    channel_type: "instructor",
    verification_status: "pending",
    publishing_status: "draft",
    version: 1,
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: id,
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "channel_media_terms_v1",
    created_by: "owner@tngo.test",
    updated_by: "owner@tngo.test",
    version: 1,
  });
  assert.equal(await f.instructors.getPublishedInstructorProfile("new-teacher"), null);
  class InputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const deps = {
    ...f.deps,
    actorUserId: () => "clerk:academy-owner",
    sha256Hex: async (value) => createHash("sha256").update(value).digest("hex"),
    requestId: () => "instructor-test",
    AcademyStudioInputError: InputError,
    academyStudioError: (error) =>
      Response.json({ error: error.code, message: error.message }, { status: error.status || 500 }),
    readAcademyStudioJson: (request) => request.json(),
    requireAcademyOwner: async () => ({
      actor: "owner@tngo.test",
      accountUserId: "clerk:academy-owner",
    }),
  };
  deps.channelAuditStatement = (
    await load("lib/server/brand-studio.ts", deps)
  ).channelAuditStatement;
  const route = await load("app/api/academy-studio/instructors/[channelId]/review/route.ts", deps);
  const response = await route.POST(
    new Request("https://tngo.tv", {
      method: "POST",
      headers: { "idempotency-key": "instructor-public-fixture" },
      body: JSON.stringify({
        action: "approve",
        displayName: "Reviewed Teacher",
        headline: "Learn responsible outdoor skills.",
      }),
    }),
    { params: Promise.resolve({ channelId: id }) },
  );
  assert.equal(response.status, 200, await response.clone().text());
  const profile = await f.instructors.getPublishedInstructorProfile("new-teacher");
  assert.equal(profile.displayName, "Reviewed Teacher");
  assert.equal(profile.headline, "Learn responsible outdoor skills.");
  assert.deepEqual(profile.courses, []);
  assert.doesNotMatch(
    JSON.stringify(profile),
    /Private legal name|owner@|idempotency|verified|decisionId/,
  );
});
