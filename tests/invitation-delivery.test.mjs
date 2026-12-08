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
const mail = await load("lib/server/email/cloudflare.ts", { EmailUnavailable });
const sent = [];
const env = {
  EMAIL: {
    async send(message) {
      sent.push(message);
      return { messageId: "cf-1" };
    },
  },
};
test("Cloudflare email goes from no-reply@tngo.tv and only counts with a message id", async () => {
  assert.equal(mail.emailConfigured(env), true);
  assert.equal(mail.emailConfigured({}), false);
  assert.deepEqual(
    await mail.emailTransport(env).send({ to: "a@b.invalid", subject: "Join", text: "Join TNGO" }),
    { messageId: "cf-1" },
  );
  assert.deepEqual(sent.at(-1), {
    from: { email: "no-reply@tngo.tv", name: "TNGO" },
    to: "a@b.invalid",
    subject: "Join",
    text: "Join TNGO",
  });
  const message = { to: "a@b.invalid", subject: "Join", text: "Join" };
  await assert.rejects(mail.emailTransport({}).send(message), EmailUnavailable);
  await assert.rejects(
    mail.emailTransport({ EMAIL: { send: async () => ({}) } }).send(message),
    EmailUnavailable,
  );
  // A provider error never escapes with its own message (it can carry addresses).
  await assert.rejects(
    mail
      .emailTransport({
        EMAIL: {
          send: async () => {
            throw Object.assign(new Error("a@b.invalid suppressed"), {
              code: "E_RECIPIENT_SUPPRESSED",
            });
          },
        },
      })
      .send(message),
    EmailUnavailable,
  );
  await assert.rejects(
    mail.emailTransport(env).send({ ...message, to: "a@b.invalid\r\nBcc: x@y.invalid" }),
    EmailUnavailable,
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
    emailConfigured: (bindings) => Boolean(bindings.EMAIL),
    emailTransport: () => ({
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
test("dispatch global reservation prevents concurrent sends beyond the send rate", async () => {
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
test("without the EMAIL binding dispatch is blocked and the queue is untouched", async () => {
  const f = await deliveryFixture();
  f.raw.exec(
    "INSERT INTO invitation_delivery_queue(id,email,role,actor,created_at,updated_at) VALUES('one','a@b.invalid','viewer','owner','now','now');",
  );
  assert.equal(
    (await f.service.dispatchInvitationInvite(f.db, {}, "https://fixture.invalid")).blocked,
    true,
  );
  assert.equal(f.sends(), 0);
  assert.equal(f.raw.prepare("SELECT state FROM invitation_delivery_queue").get().state, "queued");
  f.raw.close();
});
