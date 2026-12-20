import test from "node:test";
import assert from "node:assert/strict";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const owner = { actor: "trigger:owner", organizationId: "org_tngo", response: null };
function request(body) {
  return new Request("https://tngo.tv/api/studio/invitations", {
    method: "POST",
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
test("owner review binds one intended subject; no possession-only, email, overwrite or employee grant", async (t) => {
  const f = await d1Fixture(t);
  const service = await loadD1Module("lib/server/invitations.ts");
  let auth = owner;
  const route = await loadD1Module("app/api/studio/invitations/route.ts", {
    getD1: () => f.db,
    requireStudioOwner: async () => auth,
  });
  const invite = await service.issueInvitationInvite(
    f.db,
    { email: "intended@fixture.invalid", role: "viewer" },
    owner.actor,
  );
  const hash = await (await loadD1Module("lib/server/crypto.ts")).sha256Hex(invite.token);
  const user = { accountUserId: "trigger:intended", email: "intended@fixture.invalid" };
  await assert.rejects(service.acceptInvitationInvite(f.db, hash, user), {
    code: "INVITATION_RECIPIENT_MISMATCH",
  });
  const payload = {
    action: "bind",
    id: invite.id,
    accountUserId: user.accountUserId,
    evidenceReference: "review:fixture-subject",
    confirm: true,
  };
  auth = { response: Response.json({ error: "FORBIDDEN" }, { status: 403 }) };
  assert.equal((await route.POST(request(payload))).status, 403);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM account_identity_bindings WHERE record_id=?")
      .get(invite.id).n,
    0,
  );
  auth = owner;
  assert.equal((await route.POST(request({ ...payload, confirm: false }))).status, 400);
  assert.equal(
    (await route.POST(request({ ...payload, accountUserId: "intended@fixture.invalid" }))).status,
    400,
  );
  const bound = await route.POST(request(payload));
  assert.equal(bound.status, 200, await bound.clone().text());
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM audit_events WHERE action='invitation.recipient_bound' AND entity_id=? AND actor_email=?",
      )
      .get(invite.id, owner.actor).n,
    1,
  );
  assert.equal(
    (await route.POST(request({ ...payload, accountUserId: "trigger:other" }))).status,
    409,
  );
  assert.throws(
    () =>
      f.raw
        .prepare(
          "UPDATE account_identity_bindings SET account_user_id='trigger:other' WHERE record_id=?",
        )
        .run(invite.id),
    /IMMUTABLE/,
  );
  await assert.rejects(
    service.acceptInvitationInvite(f.db, hash, { ...user, accountUserId: "trigger:other" }),
    { code: "INVITATION_RECIPIENT_MISMATCH" },
  );
  assert.deepEqual(await service.acceptInvitationInvite(f.db, hash, { ...user, email: "" }), {
    role: "viewer",
    next: "/welcome",
  });
  await assert.rejects(service.acceptInvitationInvite(f.db, hash, user), {
    code: "INVITATION_UNAVAILABLE",
  });
  assert.equal(
    f.raw.prepare("SELECT accepted_user_id FROM invitations WHERE id=?").get(invite.id)
      .accepted_user_id,
    user.accountUserId,
  );
});
