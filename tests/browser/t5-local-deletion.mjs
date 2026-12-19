// Provider acknowledgements and row counts are confined to disposable local D1.
import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { checkerAccountId } from "../../scripts/local-sessions.mjs";
import { requestDeletion } from "./t5-social-interactions.mjs";

export function localClerkDeletion(identities) {
  const allowed = new Set(
    identities.map((identity) => checkerAccountId(identity).slice("clerk:".length)),
  );
  const deleted = new Set();
  const key = randomBytes(32);
  return {
    bindings: { CLERK_WEBHOOK_SECRET: "whsec_" + key.toString("base64") },
    accept(id) {
      if (!allowed.has(id) || deleted.has(id)) return false;
      deleted.add(id);
      return true;
    },
    async deliver(page, accountId) {
      const id = accountId.slice("clerk:".length);
      assert.ok(deleted.has(id), "The local Clerk service must acknowledge deletion first");
      const eventId = "msg_" + randomUUID();
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify({ type: "user.deleted", data: { id } });
      const signature =
        "v1," +
        createHmac("sha256", key)
          .update(eventId + "." + timestamp + "." + body)
          .digest("base64");
      const status = await page.evaluate(
        async (event) =>
          (
            await fetch("/api/webhooks/social-account", {
              method: "POST",
              redirect: "error",
              credentials: "omit",
              body: event.body,
              headers: {
                "content-type": "application/json",
                "svix-id": event.eventId,
                "svix-timestamp": event.timestamp,
                "svix-signature": event.signature,
              },
            })
          ).status,
        { eventId, timestamp, body, signature },
      );
      assert.equal(status, 200, "The local Clerk deletion webhook must succeed");
    },
  };
}

export async function proveLocalDeletion(member, peer, identity, worker, provider) {
  const account = checkerAccountId(identity);
  const profile = member.profile.id;
  const db = worker.localDatabase;
  const number = (sql, id) => db.prepare(sql).bind(id).first("n");
  assert.equal(
    await number(
      "SELECT count(*) n FROM memberships WHERE account_user_id=? AND status='active'",
      account,
    ),
    1,
  );
  // Closed API probes above must not have created a plaintext message.
  assert.equal(
    await number("SELECT count(*) n FROM social_messages WHERE sender_id=?", profile),
    0,
  );
  // Seed a historical row only in disposable local D1 to preserve deletion coverage.
  const historicalConversation = "historical_" + randomUUID();
  const historicalMessage = randomUUID();
  const pair = [profile, peer.profile.id].sort();
  await db
    .prepare(
      "INSERT INTO social_conversations(id,first_profile_id,second_profile_id,created_at) VALUES(?,?,?,?)",
    )
    .bind(historicalConversation, pair[0], pair[1], "2026-01-01T00:00:00Z")
    .run();
  await db
    .prepare(
      "INSERT INTO social_messages(id,conversation_id,sender_id,body,created_at) VALUES(?,?,?,?,?)",
    )
    .bind(
      historicalMessage,
      historicalConversation,
      profile,
      "Historical deletion fixture",
      "2026-01-01T00:00:00Z",
    )
    .run();
  const expected = [
    ["social_flares", "profile_id", "status='published'"],
    ["social_stories", "profile_id", "status='published'"],
    ["social_follows", "follower_id", "1"],
    ["social_messages", "sender_id", "status='sent'"],
    ["social_reports", "reporter_id", "resolved_at IS NOT NULL AND status='accepted'"],
  ];
  for (const [table, column, clause] of expected) {
    assert.ok(
      (await number(`SELECT count(*) n FROM ${table} WHERE ${column}=? AND ${clause}`, profile)) >=
        1,
      "Missing fixture evidence in " + table,
    );
  }
  await requestDeletion(member.page, identity.email);
  await provider.deliver(peer.page, account);
  assert.equal(await number("SELECT count(*) n FROM social_profiles WHERE id=?", profile), 0);
  assert.equal(
    await number("SELECT count(*) n FROM social_messages WHERE id=?", historicalMessage),
    0,
  );
  assert.equal(
    await number("SELECT count(*) n FROM social_conversations WHERE id=?", historicalConversation),
    0,
  );
  assert.equal(
    await number(
      "SELECT count(*) n FROM account_deletions WHERE account_user_id=? AND clerk_deleted_at IS NOT NULL",
      account,
    ),
    1,
  );
}
