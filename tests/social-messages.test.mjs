import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

async function fixture(t) {
  const f = await d1Fixture(t),
    domain = await loadD1Module("lib/domain/social.ts");
  for (const profile of ["a", "b", "c"])
    f.raw
      .prepare(
        "INSERT INTO social_profiles(id,account_user_id,name,created_at,updated_at) VALUES(?,?,?,?,?)",
      )
      .run(profile, "account-" + profile, profile, "2026-11-09", "2026-11-09");
  const social = await loadD1Module("lib/server/social.ts", { ...domain, ...f.deps });
  const service = await loadD1Module("lib/server/social-messages.ts", {
    ...domain,
    ...social,
    ...f.deps,
  });
  const mutual = () =>
    f.raw.exec(
      "INSERT OR IGNORE INTO social_follows VALUES('a','b','2026-11-09'),('b','a','2026-11-09')",
    );
  const message = (body = "Message") => ({ id: crypto.randomUUID(), body });
  return { ...f, domain, social, service, mutual, message };
}
const denied = (error) => error.status === 404;
test("messages require mutual follows, deduplicate retries, reject changed retry bodies and keep one conversation", async (t) => {
  const f = await fixture(t),
    input = f.message();
  await assert.rejects(f.service.sendSocialMessage("a", "b", input), denied);
  f.raw.exec("INSERT INTO social_follows VALUES('a','b','2026-11-09')");
  await assert.rejects(f.service.sendSocialMessage("a", "b", input), denied);
  f.mutual();
  const first = await f.service.sendSocialMessage("a", "b", input);
  assert.equal(first.message.body, "Message");
  assert.equal((await f.service.sendSocialMessage("a", "b", input)).message.id, input.id);
  await assert.rejects(
    f.service.sendSocialMessage("a", "b", { ...input, body: "Changed" }),
    (error) => error.status === 409,
  );
  await Promise.all([
    f.service.sendSocialMessage("a", "b", f.message()),
    f.service.sendSocialMessage("b", "a", f.message()),
  ]);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_conversations").get().n, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_messages").get().n, 3);
  await assert.rejects(f.service.messageHistory("c", "a"), denied);
  await assert.rejects(f.service.sendSocialMessage("a", "a", f.message()), denied);
});
test("unread counts use monotonic bounded read markers; muting cannot change a read position", async (t) => {
  const f = await fixture(t);
  f.mutual();
  const first = (await f.service.sendSocialMessage("a", "b", f.message())).message;
  const second = (await f.service.sendSocialMessage("a", "b", f.message())).message;
  assert.equal((await f.service.messageInbox("b")).unread, 2);
  await assert.rejects(
    f.service.updateMessageRead("b", "a", { throughSequence: second.sequence + 100 }),
    denied,
  );
  await f.service.updateMessageRead("b", "a", { throughSequence: second.sequence });
  await f.service.updateMessageRead("b", "a", { throughSequence: first.sequence });
  await f.service.updateMessageRead("b", "a", { muted: true }, true);
  assert.equal((await f.service.messageInbox("b")).unread, 0);
  assert.equal((await f.service.messageHistory("b", "a")).muted, true);
  assert.equal(
    f.raw.prepare("SELECT through_sequence FROM social_message_reads WHERE profile_id='b'").get()
      .through_sequence,
    second.sequence,
  );
});
test("either block direction, an unfollow or account suspension immediately hides reads, inbox, writes and reports", async (t) => {
  const f = await fixture(t);
  f.mutual();
  const saved = (await f.service.sendSocialMessage("a", "b", f.message())).message;
  const report = { targetId: saved.id, reason: "Spam", details: "" };
  await f.service.reportSocialMessage("b", report);
  await f.social.blockProfile("a", "b", true);
  for (const [viewer, peer] of [
    ["a", "b"],
    ["b", "a"],
  ]) {
    assert.deepEqual((await f.service.messageInbox(viewer)).conversations, []);
    await assert.rejects(f.service.messageHistory(viewer, peer), denied);
    await assert.rejects(f.service.sendSocialMessage(viewer, peer, f.message()), denied);
    await assert.rejects(
      f.service.updateMessageRead(viewer, peer, { throughSequence: saved.sequence }),
      denied,
    );
  }
  await assert.rejects(f.service.reportSocialMessage("b", report), denied);
  await f.social.blockProfile("a", "b", false);
  f.mutual();
  f.raw.exec("DELETE FROM social_follows WHERE follower_id='b' AND following_id='a'");
  await assert.rejects(f.service.messageHistory("a", "b"), denied);
  f.mutual();
  f.raw.exec("UPDATE social_profiles SET status='banned' WHERE id='b'");
  await assert.rejects(f.service.sendSocialMessage("a", "b", f.message()), denied);
});
test("Flare shares require visibility for both participants and redact content after withdrawal", async (t) => {
  const f = await fixture(t);
  f.mutual();
  f.raw.exec(
    "INSERT INTO social_flares(id,profile_id,caption,status,visibility,created_at,updated_at) VALUES('flare','c','Flare','published','followers','2026-11-09','2026-11-09');INSERT INTO social_follows VALUES('a','c','2026-11-09')",
  );
  const share = { ...f.message(""), flareId: "flare" };
  await assert.rejects(f.service.sendSocialMessage("a", "b", share), denied);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_messages").get().n, 0);
  f.raw.exec("INSERT INTO social_follows VALUES('b','c','2026-11-09')");
  await f.service.sendSocialMessage("a", "b", share);
  assert.equal((await f.service.messageHistory("b", "a")).items[0].flare.id, "flare");
  f.raw.exec("UPDATE social_flares SET status='removed' WHERE id='flare'");
  const row = (await f.service.messageHistory("b", "a")).items[0];
  assert.equal(row.flare, null);
  assert.equal(row.sharedFlare, true);
  f.raw.exec("DELETE FROM social_flares WHERE id='flare'");
  const deleted = (await f.service.messageHistory("b", "a")).items[0];
  assert.equal(deleted.flare, null);
  assert.equal(deleted.sharedFlare, true);
});
test("earlier message pages have no gaps or overlaps and cannot advance another conversation read marker", async (t) => {
  const f = await fixture(t);
  f.mutual();
  for (let n = 0; n < 51; n++)
    await f.service.sendSocialMessage("a", "b", f.message("Message " + n));
  const latest = await f.service.messageHistory("b", "a");
  assert.equal(latest.items.length, 50);
  assert.equal(latest.next, latest.items[0].sequence);
  const earlier = await f.service.messageHistory("b", "a", String(latest.next));
  assert.equal(earlier.items.length, 1);
  assert.equal(earlier.next, null);
  assert.equal(new Set([...earlier.items, ...latest.items].map((m) => m.id)).size, 51);
  await assert.rejects(f.service.messageHistory("b", "a", "-1"), (e) => e.status === 400);
});
test("a block racing after preflight cannot insert a message", async (t) => {
  const f = await fixture(t);
  f.mutual();
  let changed = false;
  const raced = {
    ...f.db,
    prepare(sql) {
      if (!changed && sql.startsWith("INSERT INTO social_messages(")) {
        changed = true;
        f.raw.exec("INSERT INTO social_blocks VALUES('b','a','2026-11-09')");
      }
      return f.db.prepare(sql);
    },
  };
  const service = await loadD1Module("lib/server/social-messages.ts", {
    ...f.domain,
    ...f.social,
    getD1: () => raced,
  });
  await assert.rejects(service.sendSocialMessage("a", "b", f.message()), denied);
  assert.equal(changed, true);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM social_messages").get().n, 0);
});
test("message reports enter owner moderation, removal clears delivery, and account deletion cascades private records", async (t) => {
  const f = await fixture(t);
  f.mutual();
  const saved = (await f.service.sendSocialMessage("a", "b", f.message())).message;
  await assert.rejects(
    f.service.reportSocialMessage("c", { targetId: saved.id, reason: "Spam" }),
    denied,
  );
  await f.service.reportSocialMessage("b", { targetId: saved.id, reason: "Spam" });
  const moderation = await loadD1Module("lib/server/social-moderation.ts", {
    ...f.domain,
    ...f.social,
    ...f.deps,
  });
  const reports = (await moderation.listSocialReports()).reports;
  assert.equal(reports.length, 1);
  assert.equal(reports[0].message_body, "Message");
  await moderation.resolveSocialReport("owner", reports[0].id, { action: "remove" });
  assert.equal((await f.service.messageHistory("b", "a")).items.length, 0);
  assert.equal(f.raw.prepare("SELECT body FROM social_messages").get().body, "");
  f.raw.exec("DELETE FROM social_profiles WHERE id='a'");
  for (const table of [
    "social_conversations",
    "social_messages",
    "social_message_reads",
    "social_message_reports",
  ])
    assert.equal(f.raw.prepare("SELECT count(*) n FROM " + table).get().n, 0);
});
