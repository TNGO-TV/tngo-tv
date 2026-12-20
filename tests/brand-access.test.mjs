import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("brand invitations remain owner-issued, channel-scoped and one-time", async () => {
  const [collection, invitationMutation, membershipMutation, acceptance, acceptancePage] =
    await Promise.all([
      read("../app/api/studio/brand-access/route.ts"),
      read("../app/api/studio/brand-access/invitations/[invitationId]/route.ts"),
      read("../app/api/studio/brand-access/memberships/[membershipId]/route.ts"),
      read("../app/api/brand-studio/invitations/accept/route.ts"),
      read("../app/channel-access/access-client.tsx"),
    ]);

  assert.match(collection, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(invitationMutation, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(membershipMutation, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/);
  assert.match(collection, /crypto\.getRandomValues\(bytes\)/);
  assert.match(collection, /const tokenSha256 = await sha256Hex\(rawToken\)/);
  assert.match(collection, /token_sha256, status, expires_at/);
  assert.match(collection, /\/channel-access#invite=/);
  assert.match(collection, /expiresInDays < 1 \|\| expiresInDays > 7/);
  assert.match(collection, /JOIN channel_studio_workspaces workspace/);
  assert.match(collection, /workspace\.status = 'active'/);
  assert.match(collection, /db\.batch\(\[/);
  assert.match(invitationMutation, /status = 'pending' AND version = \?/);
  assert.match(membershipMutation, /version = \?/);

  assert.match(acceptance, /requireSameOrigin\(request\)/);
  assert.match(acceptance, /const accountUserId = actorUserId\(\)/);
  assert.match(acceptance, /binding\.account_user_id !== accountUserId/);
  assert.match(acceptance, /status = 'pending' AND expires_at > \?/);
  assert.match(acceptance, /SET status = 'accepted', accepted_by = \?/);
  assert.doesNotMatch(acceptance, /SET status = 'accepted', token_sha256/);
  assert.match(acceptance, /AND invited_email = \? AND token_sha256 = \?/);
  assert.match(acceptance, /INSERT INTO channel_memberships/);
  assert.doesNotMatch(acceptance, /organization_memberships/);
  assert.match(acceptance, /brand_access\.invitation_accepted/);

  const acceptanceAuditPayload = acceptance.slice(
    acceptance.indexOf("const auditPayload = JSON.stringify"),
    acceptance.indexOf("const auditPayloadSha256"),
  );
  assert.doesNotMatch(acceptanceAuditPayload, /rawToken|tokenSha256|consumedTokenSha256/);

  assert.match(acceptancePage, /window\.location\.hash/);
  assert.match(acceptancePage, /window\.history\.replaceState/);
  assert.match(acceptancePage, /sessionStorage\.removeItem\(storageKey\)/);
  assert.doesNotMatch(acceptancePage, /\{token\}/);
});
