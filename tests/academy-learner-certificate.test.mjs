import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

test("learner course links only to the certificate issued for this enrolment", async (t) => {
  const { core, learning } = await d1Fixture(t);
  for (const user of ["first", "second"]) await learning.enrolD1Free("course", user);
  const certificateId = async (user) =>
    (await core.d1LearnerCourse("course", user)).enrollment.certificateId;
  assert.equal(await certificateId("first"), null);
  await learning.saveD1Progress("course", "lesson", "first", 100);
  const [issued] = await core.d1Certificates("first");
  assert.equal(await certificateId("first"), issued.id);
  assert.equal(await certificateId("second"), null);
});
