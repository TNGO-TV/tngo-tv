import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";
test("lead survives email failure; retry succeeds; free sign-ins deduplicate; intake is bounded", async (t) => {
  const f = await d1Fixture(t);
  let sent = false,
    calls = 0;
  const leads = await loadD1Module("lib/server/academy-d1-leads.ts", {
    ...f.deps,
    ...f.core,
    sha256Hex: f.sha256Hex,
    academyLeadEmail: () => ({
      send: async () => {
        calls++;
        return sent;
      },
    }),
  });
  const input = {
    courseId: "course",
    accountUserId: "trigger:learner",
    email: "learner@tngo.test",
    kind: "free_lesson",
  };
  const lead = await leads.createD1Lead(input);
  assert.equal(f.raw.prepare("SELECT email FROM course_leads WHERE id=?").get(lead.id).email, "");
  assert.equal(
    f.raw.prepare("SELECT email_status FROM course_leads WHERE id=?").get(lead.id).email_status,
    "failed",
  );
  await leads.createD1Lead(input);
  assert.equal(calls, 1);
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM course_leads").get().n, 1);
  sent = true;
  await leads.notifyAcademyLead(lead.id);
  assert.equal(
    f.raw.prepare("SELECT email_status FROM course_leads WHERE id=?").get(lead.id).email_status,
    "sent",
  );
  for (let i = 0; i < 10; i++) await leads.academyLeadRateLimit("identity");
  await assert.rejects(() => leads.academyLeadRateLimit("identity"), /try later/);
});
