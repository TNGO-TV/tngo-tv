import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { checkerSessions, checkerAccountId } from "../scripts/local-sessions.mjs";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { bindingPlan } from "../scripts/account-id-binding-plan.mjs";

test("signed-in profile draft saves return 200 with one version and audit; stale replays return 409", async (t) => {
  const owner = { id: "fixture_owner", email: "owner@tngo.test" };
  const outsider = { id: "fixture_other", email: owner.email };
  const sessions = checkerSessions([owner, outsider]);
  sessions.bindings.TNGO_CLERK_OWNER_USER_ID += "," + checkerAccountId(outsider).slice(6);
  const worker = await publicWorker(t, sessions.bindings, process.cwd(), sessions.outbound);
  const db = await worker.getD1Database("DB");
  await db
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES ('draft-owner','org_tngo',?,NULL,'owner','active')",
    )
    .bind(owner.email)
    .run();
  const slug = "pof-usa";
  const channelId = await db
    .prepare("SELECT id FROM channels WHERE slug=? AND organization_id='org_tngo'")
    .bind(slug)
    .first("id");
  assert.ok(channelId);
  const profile = db
    .prepare("SELECT * FROM channel_public_profiles WHERE channel_id=?")
    .bind(channelId);
  const audits = db
    .prepare(
      "SELECT * FROM channel_audit_events WHERE channel_id=? AND action='channel_public_profile.saved' ORDER BY rowid",
    )
    .bind(channelId);
  const revision = db.prepare("SELECT version FROM watch_public_revision WHERE id=1");
  assert.equal(await profile.first(), null);
  assert.deepEqual((await audits.all()).results, []);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const context = await browser.newContext();
  const { origin } = await worker.ready;
  await sessions.configure(context, origin, owner);
  const url = origin + "/api/brand-studio/channels/" + slug + "/public-profile";
  const attempt = (client) =>
    client.request.post(url, {
      headers: { origin },
      data: {
        expectedVersion: 0,
        description: "Unbound attempt",
        officialContactUrl: "https://example.test/contact",
        recipients: [],
      },
    });
  assert.equal(
    (await attempt(context)).status(),
    403,
    "matching verified contact cannot claim an unbound membership",
  );
  const reviewed = {
    table: "organization_memberships",
    recordId: "draft-owner",
    accountUserId: checkerAccountId(owner),
    evidenceReference: "review:explicit-owner-proof",
  };
  const statements = (entries) =>
    bindingPlan(entries)
      .split("\n")
      .slice(1, -2)
      .map((sql) => db.prepare(sql));
  await db.batch(statements([reviewed]));
  await db.batch(statements([reviewed]));
  assert.equal(
    await db.prepare("SELECT count(*) AS n FROM account_identity_bindings").first("n"),
    1,
  );
  await assert.rejects(
    db.batch(statements([{ ...reviewed, accountUserId: checkerAccountId(outsider) }])),
  );
  assert.equal(
    await db
      .prepare("SELECT account_user_id FROM organization_memberships WHERE id='draft-owner'")
      .first("account_user_id"),
    checkerAccountId(owner),
  );
  const otherContext = await browser.newContext();
  await sessions.configure(otherContext, origin, outsider);
  assert.equal(
    (await attempt(otherContext)).status(),
    403,
    "another allowlisted subject with the same contact is not the owner",
  );
  for (const expectedVersion of [0, 1]) {
    if (expectedVersion === 1) {
      await db
        .prepare("UPDATE organization_memberships SET user_email='' WHERE id='draft-owner'")
        .run();
      assert.equal((await attempt(otherContext)).status(), 403);
    }
    const draft = {
      expectedVersion,
      description: "Local draft " + (expectedVersion + 1),
      officialContactUrl: "https://example.test/contact",
      recipients: [{ id: "general", label: "General", email: "general@example.test" }],
    };
    const post = () => context.request.post(url, { headers: { origin }, data: draft });
    const before = await revision.first("version");
    const response = await post();
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).profile.version, expectedVersion + 1);
    const saved = await profile.first();
    assert.equal(saved.version, expectedVersion + 1);
    assert.equal(JSON.parse(saved.draft_json).description, draft.description);
    const events = (await audits.all()).results;
    assert.equal(events.length, expectedVersion + 1);
    assert.equal(JSON.parse(events.at(-1).payload_json).version, expectedVersion + 1);
    const after = await revision.first("version");
    assert.ok(after > before, "the migrated profile trigger advanced the watch revision");
    const replay = await post();
    assert.equal(replay.status(), 409);
    assert.equal((await replay.json()).error, "PROFILE_VERSION_CONFLICT");
    assert.deepEqual(await profile.first(), saved);
    assert.deepEqual((await audits.all()).results, events);
    assert.equal(await revision.first("version"), after);
  }
});
