import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";
class BrandStudioInputError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    Object.assign(this, { code, status });
  }
}
const helpers = await load("lib/server/crypto.ts"),
  domain = await load("lib/domain/invitations.ts");
const access = await load("lib/server/invitations.ts", {
  ...helpers,
  ...domain,
  BrandStudioInputError,
});
const feedback = await load("lib/server/member-feedback.ts", { ...access, BrandStudioInputError });
test("feedback strips URL secrets, validates same origin, message and width", () => {
  assert.deepEqual(
    feedback.feedbackDetails(
      { message: "  Something broke  ", url: "/watch?token=secret#private", width: "390" },
      "https://tngo.tv",
    ),
    { message: "Something broke", url: "/watch", width: 390 },
  );
  for (const input of [
    { message: "", url: "/", width: 390 },
    { message: "ok", url: "https://attacker.invalid", width: 390 },
    { message: "ok", url: "/", width: 0 },
  ])
    assert.throws(() => feedback.feedbackDetails(input, "https://tngo.tv"));
});
test("screenshots reject executable, spoofed and oversized uploads", () => {
  assert.throws(() => feedback.feedbackImageType(new TextEncoder().encode("<svg/>"), "image/png"));
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(feedback.feedbackImageType(png, "image/png"), "image/png");
  assert.throws(() => feedback.feedbackImageType(png, "image/jpeg"));
  assert.throws(() => feedback.feedbackImageType(new Uint8Array(6 * 1024 * 1024), "image/png"));
});
test("feedback persists verified user role and private screenshot, rate limits, cleans orphaned R2 on D1 failure", async () => {
  const raw = new DatabaseSync(":memory:");
  raw.exec(
    "CREATE TABLE invitation_rate_limits(key TEXT PRIMARY KEY,window INTEGER,count INTEGER);",
  );
  raw.exec(await readFile(new URL("../drizzle/0102_member_feedback.sql", import.meta.url), "utf8"));
  class S {
    constructor(sql, args = []) {
      Object.assign(this, { sql, args });
    }
    bind(...args) {
      return new S(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async run() {
      return raw.prepare(this.sql).run(...this.args);
    }
  }
  const db = { prepare: (sql) => new S(sql) },
    objects = new Map(),
    bucket = {
      put: async (key, value) => objects.set(key, value),
      delete: async (key) => objects.delete(key),
    },
    png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const user = { accountUserId: "clerk:user_one", role: "creator" },
    details = { message: "Button does not open", url: "/account", width: 390 };
  await feedback.saveMemberFeedback(db, bucket, user, details, { bytes: png, type: "image/png" });
  const row = raw.prepare("SELECT * FROM member_feedback").get();
  assert.equal(row.account_user_id, user.accountUserId);
  assert.equal(row.role, "creator");
  assert.equal(objects.size, 1);
  for (let i = 0; i < 9; i++) await feedback.saveMemberFeedback(db, bucket, user, details);
  await assert.rejects(feedback.saveMemberFeedback(db, bucket, user, details), {
    code: "RATE_LIMITED",
  });
  raw.exec("DROP TABLE member_feedback");
  await assert.rejects(
    feedback.saveMemberFeedback(db, bucket, { ...user, accountUserId: "clerk:user_two" }, details, {
      bytes: png,
      type: "image/png",
    }),
  );
  assert.equal(objects.size, 1);
  raw.close();
});
