import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./helpers/studios-fixture.mjs";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
const domain = await load("lib/domain/invitations.ts");
const { previewInvitationCsv } = await load("lib/domain/invitation-import.ts", domain);
test("bulk preview validates duplicates, brands, roles and RFC4180 quoting", () => {
  const rows = previewInvitationCsv(
    'email,role,brand\r\nPerson@fixture.invalid,Brand,"Brand, Inc"\r\nperson@fixture.invalid,viewer,\r\ninvalid,owner,\r\nother@fixture.invalid,creator,',
    new Set(),
    new Map([["brand, inc", "brand-1"]]),
  );
  assert.equal(rows[0].brand, "brand-1");
  assert.equal(rows[0].error, null);
  assert.equal(rows[1].error, "Duplicate email");
  assert.equal(rows[2].error, "Invalid email");
  assert.equal(rows[3].role, "creator");
  assert.throws(() => previewInvitationCsv("email,role\nx@y.invalid,viewer", new Set(), new Map()));
  assert.throws(() =>
    previewInvitationCsv('email,role,brand\na@b.invalid,viewer,"', new Set(), new Map()),
  );
});
test("bulk preview rejects existing invites and imports above 1000 rows", () => {
  assert.equal(
    previewInvitationCsv(
      "email,role,brand\na@b.invalid,viewer,",
      new Set(["a@b.invalid"]),
      new Map(),
    )[0].error,
    "Duplicate email",
  );
  assert.throws(() =>
    previewInvitationCsv(
      "email,role,brand\n" +
        Array.from({ length: 1001 }, (_, i) => `${i}@b.invalid,viewer,`).join("\n"),
      new Set(),
      new Map(),
    ),
  );
});
class EmailUnavailable extends Error {}
const ses = await load("lib/server/email/ses.ts", { EmailUnavailable });
const env = {
  AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "fixture",
  AWS_SECRET_ACCESS_KEY: "fixture",
  SES_FROM_EMAIL: "mail@fixture.invalid",
};
test("SES requests use SigV4, never URL credentials; quota blocks sandbox and small accounts", async () => {
  let calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return new Response(
      url.endsWith("/account")
        ? JSON.stringify({ ProductionAccessEnabled: false, SendingEnabled: true })
        : "<Max24HourSend>200</Max24HourSend><SentLast24Hours>0</SentLast24Hours><MaxSendRate>1</MaxSendRate>",
    );
  };
  const quota = await ses.sesReadiness(env, fetcher);
  assert.equal(quota.ready, false);
  assert.equal(quota.production, false);
  assert.equal(quota.max24HourSend, 200);
  assert.match(calls[0].options.headers.authorization, /AWS4-HMAC-SHA256/);
  assert.ok(!calls[0].url.includes("fixture"));
  await assert.rejects(ses.sesReadiness({}, fetcher));
});
test("SES only acknowledges an email with provider MessageId", async () => {
  const transport = ses.sesTransport(env, async () => new Response("<MessageId>ses-1</MessageId>"));
  assert.deepEqual(
    await transport.send({ to: "a@b.invalid", subject: "Join", text: "Join TNGO" }),
    { messageId: "ses-1" },
  );
  await assert.rejects(
    ses
      .sesTransport(env, async () => new Response("denied", { status: 403 }))
      .send({ to: "a@b.invalid", subject: "Join", text: "Join" }),
  );
});
async function deliveryFixture(extra = {}) {
  const raw = new DatabaseSync(":memory:");
  raw.exec(`CREATE TABLE invitations(id TEXT PRIMARY KEY,status TEXT,updated_at TEXT);`);
  raw.exec(
    await readFile(new URL("../drizzle/0101_invitation_delivery.sql", import.meta.url), "utf8"),
  );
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
      return { meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new S(sql),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        for (const statement of statements) await statement.run();
        raw.exec("COMMIT");
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  let sends = 0;
  const service = await load("lib/server/invitation-delivery.ts", {
    ...domain,
    previewInvitationCsv,
    invitationEmail: (input) => ({ to: input.to, text: input.url }),
    BrandStudioInputError: Error,
    sesReadiness: async () => ({ ready: true, maxSendRate: 1 }),
    sesTransport: () => ({
      send: async () => {
        sends++;
        return { messageId: "provider-id" };
      },
    }),
    issueInvitationInvite: async () => {
      raw.exec("INSERT INTO invitations VALUES('invite','invited','now')");
      return { id: "invite", token: "fragment" };
    },
    revokeInvitationInvite: async () => {},
    ...extra,
  });
  return { raw, db, service, sends: () => sends };
}
test("dispatch global reservation prevents concurrent sends beyond SES rate", async () => {
  const f = await deliveryFixture();
  f.raw.exec(
    "INSERT INTO invitation_delivery_queue(id,email,role,actor,created_at,updated_at) VALUES('one','a@b.invalid','viewer','owner','now','now'),('two','c@b.invalid','viewer','owner','now','now');",
  );
  const results = await Promise.all([
    f.service.dispatchInvitationInvite(f.db, env, "https://fixture.invalid"),
    f.service.dispatchInvitationInvite(f.db, env, "https://fixture.invalid"),
  ]);
  assert.equal(f.sends(), 1);
  assert.equal(results.filter((x) => x.waiting).length, 1);
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM invitation_delivery_queue WHERE state='queued'").get().n,
    1,
  );
  f.raw.close();
});
test("sandbox blocks dispatch without consuming queue; bounce and complaint fail pending invite", async () => {
  const f = await deliveryFixture({
    sesReadiness: async () => ({ ready: false, production: false, max24HourSend: 200 }),
  });
  assert.equal(
    (await f.service.dispatchInvitationInvite(f.db, env, "https://fixture.invalid")).blocked,
    true,
  );
  assert.equal(f.sends(), 0);
  f.raw.exec(
    "INSERT INTO invitations VALUES('invite','invited','now');INSERT INTO invitation_delivery_queue(id,email,role,actor,state,invite_id,message_id,created_at,updated_at) VALUES('one','a@b.invalid','viewer','owner','sent','invite','provider-id','now','now');",
  );
  await f.service.failInvitationDelivery(f.db, "provider-id", "Bounce");
  assert.equal(f.raw.prepare("SELECT status FROM invitations").get().status, "failed");
  assert.equal(f.raw.prepare("SELECT state FROM invitation_delivery_queue").get().state, "failed");
  f.raw.close();
});
