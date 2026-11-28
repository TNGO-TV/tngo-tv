import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
const layout = await load("lib/server/email/layout.ts");
for (const kind of [
  "invite",
  "welcome",
  "email-verification",
  "course-receipt",
  "upload-published",
  "upload-needs-changes",
  "feedback-received",
])
  test(kind + " has one safe branded action and a plain text equivalent", async () => {
    const { template } = await load("lib/server/email/templates/" + kind + ".ts", layout);
    const message = template({
      to: "recipient@fixture.invalid",
      url: "https://tngo.tv/account?a=1&b=2",
    });
    assert.equal((message.html.match(/<a /g) ?? []).length, 1);
    assert.match(message.html, /alt="TNGO"/);
    assert.match(message.html, /&amp;b=2/);
    assert.ok(message.text.includes("https://tngo.tv/account"));
    assert.ok(!message.html.includes("OWNER TO CONFIRM"));
    assert.throws(() =>
      template({ to: "recipient@fixture.invalid", url: "https://attacker.invalid/account" }),
    );
    assert.throws(() => template({ to: "recipient@fixture.invalid", url: "javascript:alert(1)" }));
  });
test("transactional notification preferences honor email and per-category choices", async () => {
  let settings = { email: true, upload: false, course: true };
  const db = {
    prepare: () => ({
      bind: () => ({ first: async () => ({ notifications_json: JSON.stringify(settings) }) }),
    }),
  };
  const { emailPreferenceAllows } = await load(
    "lib/server/email/messages.ts",
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["template" + i, () => ({})])),
  );
  assert.equal(await emailPreferenceAllows(db, "upload-published", "a@b.invalid"), false);
  assert.equal(await emailPreferenceAllows(db, "course-receipt", "a@b.invalid"), true);
  settings = { email: false, upload: true, course: true };
  assert.equal(await emailPreferenceAllows(db, "course-receipt", "a@b.invalid"), false);
  assert.equal(await emailPreferenceAllows(db, "invite", "a@b.invalid"), true);
});
test("account-bound mail honors preferences for staff and changed emails without an invitation-email match", async () => {
  const { emailPreferenceAllows } = await load(
    "lib/server/email/messages.ts",
    Object.fromEntries(Array.from({ length: 7 }, (_, i) => ["template" + i, () => ({})])),
  );
  const db = {
    prepare: (sql) => {
      assert.ok(!sql.includes("JOIN invitations"));
      return {
        bind: (subject) => {
          assert.equal(subject, "clerk:user_owner");
          return { first: async () => ({ notifications_json: '{"email":false,"upload":true}' }) };
        },
      };
    },
  };
  assert.equal(
    await emailPreferenceAllows(db, "feedback-received", "new@fixture.invalid", "clerk:user_owner"),
    false,
  );
});
