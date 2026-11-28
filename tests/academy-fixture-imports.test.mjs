import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("the D1 fixture follows a route re-export and uses its migrated database through nested imports", async (t) => {
  const a = await d1Fixture(t),
    b = await d1Fixture(t);
  const file = "app/api/academy/courses/[courseId]/enroll/route.ts";
  const learner = () => ({ principal: { accountUserId: "member" }, response: null });
  const load = (f) => loadD1Module(file, { ...f.deps, requireAcademyLearner: learner });
  const first = await load(a),
    second = await load(b);
  const request = new Request("https://tngo.tv/api/academy/courses/course/enroll", {
    method: "POST",
  });
  const params = { params: Promise.resolve({ courseId: "course" }) };
  assert.equal((await first.POST(request, params)).status, 200);
  assert.equal(a.raw.prepare("SELECT COUNT(*) AS n FROM enrolments").get().n, 1);
  assert.equal(b.raw.prepare("SELECT COUNT(*) AS n FROM enrolments").get().n, 0);
  assert.equal((await second.POST(request, params)).status, 200);
  assert.equal(b.raw.prepare("SELECT COUNT(*) AS n FROM enrolments").get().n, 1);
});
