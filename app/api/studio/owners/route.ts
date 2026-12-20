import { logError } from "../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { createClerkClient } from "@clerk/backend";
import { getD1 } from "../../../../db";
import { BrandStudioInputError, readBoundedJson } from "../../../../lib/server/brand-studio";
import {
  clerkConfiguration,
  type ClerkEnvironment,
} from "../../../../lib/server/clerk-configuration";
import {
  configuredOwnerSubjects,
  customerFromClerkUser,
} from "../../../../lib/server/clerk-customer";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, actorUserId } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const ownerRows = "organization_id = 'org_tngo' AND role IN ('owner','platform_owner')";
const activeOwners = ownerRows + " AND status = 'active'";
const currentActor = `EXISTS (SELECT 1 FROM organization_memberships WHERE ${activeOwners} AND account_user_id = ?)`;

function directory() {
  const config = clerkConfiguration(env as ClerkEnvironment);
  if (!config.enabled) throw new Error("Owner directory unavailable");
  return createClerkClient({ secretKey: config.secretKey, publishableKey: config.publishableKey })
    .users;
}
function failure(error: unknown) {
  if (error instanceof BrandStudioInputError)
    return apiError(error.code, error.message, error.status);
  return apiError(
    "OWNER_MANAGEMENT_UNAVAILABLE",
    "Owner management is temporarily unavailable.",
    503,
  );
}
const privateHeaders = { "cache-control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const subjects = [
      ...configuredOwnerSubjects((env as ClerkEnvironment).TNGO_CLERK_OWNER_USER_ID),
    ];
    const configured = new Set(subjects.map((id) => `clerk:${id}`));
    for (const sub of (env as { TRIGGER_OWNER_SUBJECTS?: string }).TRIGGER_OWNER_SUBJECTS?.split(
      ",",
    ) ?? []) {
      if (sub.trim()) configured.add(`trigger:${sub.trim()}`);
    }
    const rows = await getD1()
      .prepare(
        `SELECT account_user_id AS accountUserId,status FROM organization_memberships WHERE ${ownerRows} AND ${currentActor} ORDER BY account_user_id`,
      )
      .bind(actorUserId())
      .all<{ accountUserId: string | null; status: string }>();
    return Response.json(
      {
        owners: rows.results.map(({ accountUserId, status }) => ({
          accountUserId,
          status,
          configured: Boolean(accountUserId && configured.has(accountUserId)),
        })),
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    const response = failure(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.owners.request", error, { request, status: response.status });
    return response;
  }
}

async function changeOwner(request: Request, grant: boolean) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const payload = await readBoundedJson<{ accountUserId?: unknown }>(request, 2048);
    const accountUserId = typeof payload?.accountUserId === "string" ? payload.accountUserId : "";
    if (
      !/^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]+)$/.test(accountUserId) ||
      accountUserId.length > 200
    )
      return apiError("INVALID_ACCOUNT", "Enter the verified account ID.");
    const currentAccountId = actorUserId();
    const db = getD1();
    if (!grant && accountUserId === currentAccountId) {
      const other = await db
        .prepare(
          `SELECT 1 FROM organization_memberships WHERE ${activeOwners} AND account_user_id<>? LIMIT 1`,
        )
        .bind(accountUserId)
        .first();
      return other
        ? apiError("OWNER_SELF_REVOKE", "You cannot revoke your own membership.", 409)
        : apiError("LAST_OWNER", "The last active owner must keep access.", 409);
    }
    let change: D1PreparedStatement;
    if (grant) {
      // The administrator names the exact subject. Never discover/link it by email.
      if (accountUserId.startsWith("clerk:")) {
        const user = await directory().getUser(accountUserId.slice(6));
        const account = user ? customerFromClerkUser(user) : null;
        if (!account || account.accountUserId !== accountUserId)
          return apiError("ACCOUNT_UNAVAILABLE", "An active verified account is required.", 404);
      } else {
        const subjects = new Set(
          ((env as { TRIGGER_OWNER_SUBJECTS?: string }).TRIGGER_OWNER_SUBJECTS ?? "")
            .split(",")
            .map((s) => `trigger:${s.trim()}`),
        );
        if (!subjects.has(accountUserId))
          return apiError(
            "ACCOUNT_UNAVAILABLE",
            "The owner subject must first be configured.",
            404,
          );
      }
      const tombstone = `deleted_${await sha256Hex(accountUserId)}`;
      if (
        await db
          .prepare("SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?)")
          .bind(accountUserId, tombstone)
          .first()
      )
        return apiError("ACCOUNT_UNAVAILABLE", "An active verified account is required.", 404);
      change = db
        .prepare(
          `INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status)
        SELECT ?, 'org_tngo', '', ?, 'owner', 'active' WHERE ${currentActor}
        AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?))
        ON CONFLICT(organization_id,account_user_id) WHERE account_user_id IS NOT NULL DO UPDATE SET role='owner', status='active'
        WHERE organization_memberships.status<>'active' OR organization_memberships.role NOT IN ('owner','platform_owner')`,
        )
        .bind(crypto.randomUUID(), accountUserId, currentAccountId, accountUserId, tombstone);
    } else {
      change = db
        .prepare(
          `UPDATE organization_memberships SET status='revoked' WHERE ${activeOwners}
        AND account_user_id=? AND account_user_id<>? AND ${currentActor}
        AND (SELECT COUNT(*) FROM organization_memberships WHERE ${activeOwners})>1`,
        )
        .bind(accountUserId, currentAccountId, currentAccountId);
    }
    // D1 executes a batch as one transaction. A failed audit rolls back the membership change.
    const audit = db
      .prepare(
        `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
      SELECT ?,organization_id,?,?,'organization_membership',id,?,'{}' FROM organization_memberships
      WHERE organization_id='org_tngo' AND account_user_id=? AND changes()=1`,
      )
      .bind(
        crypto.randomUUID(),
        await sha256Hex(currentAccountId),
        grant ? "owner.granted" : "owner.revoked",
        crypto.randomUUID(),
        accountUserId,
      );
    const [result] = await db.batch([change, audit]);
    if (!result.meta.changes) {
      const current = await requireStudioOwner(request, { sameOrigin: true });
      if (current.response) return current.response;
      const row = await db
        .prepare(
          `SELECT status FROM organization_memberships WHERE ${ownerRows} AND account_user_id=?`,
        )
        .bind(accountUserId)
        .first<{ status: string }>();
      if (!row || row.status !== (grant ? "active" : "revoked"))
        return apiError("OWNER_CHANGE_REFUSED", "The membership could not be changed.", 409);
    }
    return Response.json({ status: grant ? "active" : "revoked" }, { headers: privateHeaders });
  } catch (error) {
    const response = failure(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && error.name === "AbortError")
    )
      logError("studio.owners.request", error, { request, status: response.status });
    return response;
  }
}
export function POST(request: Request) {
  return changeOwner(request, true);
}
export function DELETE(request: Request) {
  return changeOwner(request, false);
}
