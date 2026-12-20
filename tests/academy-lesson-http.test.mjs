import { withCustomerContext } from "../lib/server/customer-context.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { asCustomer, getCustomerContext } from "./helpers/customer-context.mjs";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const learnerPath = "app/api/academy/learner/courses/[courseId]/lessons/[lessonId]";
const previewPath = "app/api/academy/courses/[courseId]/preview/[lessonId]";
const context = { params: Promise.resolve({ courseId: "course", lessonId: "lesson" }) };
const member = (callback) => asCustomer("member@example.test", "learner", callback);
const request = (method, body, origin = "https://tngo.tv") =>
  new Request("https://tngo.tv/api/academy", {
    method,
    headers: { origin, "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });

async function lessonHandlers(t) {
  const f = await d1Fixture(t);
  const http = await loadD1Module("lib/server/request.ts", { getCustomerContext });
  const learner = await loadD1Module("lib/server/academy-learner.ts", {
    ...http,
    getCustomerContext,
    BrandStudioInputError: f.deps.AcademyLearnerInputError,
    readBoundedJson: async (req) => req.json(),
  });
  const deps = {
    ...f.deps,
    ...f.core,
    ...f.learning,
    ...http,
    ...learner,
    readAcademyLearnerJson: async (req) => req.json(),
    env: {},
    muxSigningKey: () => null,
  };
  Object.assign(deps, await loadD1Module("lib/server/academy-d1-preview.ts", deps));
  Object.assign(deps, await loadD1Module("lib/server/academy-d1-routes.ts", deps));
  return { ...f, load: (path) => loadD1Module(path + "/route.ts", deps) };
}

test("each private lesson handler requires a signed-in account and an enrolment for that course", async (t) => {
  const f = await lessonHandlers(t);
  for (const name of [
    "content",
    "file",
    "forum",
    "notes",
    "view",
    "resume",
    "captions",
    "playback",
  ]) {
    const route = await f.load(learnerPath + "/" + name);
    const get = () => route.GET(request("GET"), context);
    assert.equal((await asCustomer(null, null, get)).status, 401, name);
    assert.equal((await member(get)).status, 404, name);
    for (const method of ["POST", "PUT"].filter((method) => route[method])) {
      assert.equal(
        (await member(() => route[method](request(method, {}, "https://invalid.example"), context)))
          .status,
        403,
        name + " " + method,
      );
    }
  }
  await f.learning.enrolD1Free("course", "learner");
  for (const [name, expected] of [
    ["forum", { available: false, posts: [] }],
    ["notes", { notes: [] }],
    ["view", { ok: true }],
  ]) {
    const route = await f.load(learnerPath + "/" + name);
    const res = await member(() => route.GET(request("GET"), context));
    assert.equal(res.status, 200, name);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await res.json(), expected);
  }
  const route = await f.load(learnerPath + "/view");
  const id = crypto.randomUUID();
  for (let i = 0; i < 2; i++)
    assert.equal((await member(() => route.POST(request("POST", { id }), context))).status, 200);
  assert.equal(
    f.raw.prepare("SELECT COUNT(*) AS n FROM academy_lesson_views WHERE id=?").get(id).n,
    1,
  );
});

test("preview handlers refuse a lesson that is not offered as a preview", async (t) => {
  const f = await lessonHandlers(t);
  f.raw.exec("UPDATE courses SET status='draft' WHERE id='course'");
  for (const suffix of ["", "/content", "/file", "/view"]) {
    const route = await f.load(previewPath + suffix);
    const method = route.GET ? "GET" : "POST";
    const response = await asCustomer(null, null, () =>
      route[method](
        request(method, method === "GET" ? undefined : { id: crypto.randomUUID() }),
        context,
      ),
    );
    assert.equal(response.status, 404, suffix);
  }
  assert.equal(f.raw.prepare("SELECT COUNT(*) AS n FROM academy_lesson_views").get().n, 0);
});

test("contact-free Trigger learners retain enrolled lesson access without email-based linking", async (t) => {
  const f = await lessonHandlers(t);
  const route = await f.load(learnerPath + "/notes");
  const run = (id, email = "") =>
    withCustomerContext(
      {
        user: {
          accountUserId: id,
          email,
          displayName: "Learner",
          fullName: null,
          provider: "trigger",
        },
        clerkSessionPresent: false,
      },
      () => route.GET(request("GET"), context),
    );
  await f.learning.enrolD1Free("course", "trigger:learner");
  assert.equal((await run("trigger:learner", "legacy@example.test")).status, 200);
  assert.equal((await run("trigger:learner")).status, 200);
  assert.equal((await run("trigger:other", "legacy@example.test")).status, 404);
  assert.equal((await run("trigger:other")).status, 404);
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM enrolments WHERE course_id='course'").get()
      .account_user_id,
    "trigger:learner",
  );
});
