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
import { apiError } from "../../../../lib/server/request";
import { requireStudioOwner } from "../../../../lib/server/studio";

const ownerRows = "organization_id = 'org_tngo' AND role IN ('owner','platform_owner')";
const activeOwners = ownerRows + " AND status = 'active'";
const currentActor = `EXISTS (SELECT 1 FROM organization_memberships WHERE ${activeOwners} AND user_email = ?)`;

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
    const configured = new Set<string>();
    const users = directory();
    for (let start = 0; start < subjects.length; start += 100) {
      const { data } = await users.getUserList({
        userId: subjects.slice(start, start + 100),
        limit: 100,
      });
      for (const user of data) {
        const primary = user.emailAddresses.find(
          (email) => email.id === user.primaryEmailAddressId,
        );
        if (primary?.verification?.status === "verified")
          configured.add(primary.emailAddress.trim().toLowerCase());
      }
    }
    const rows = await getD1()
      .prepare(
        `SELECT user_email AS email,status FROM organization_memberships WHERE ${ownerRows} AND ${currentActor} ORDER BY user_email`,
      )
      .bind(auth.actor)
      .all<{ email: string; status: string }>();
    return Response.json(
      {
        owners: rows.results.map(({ email, status }) => ({
          email,
          status,
          configured: configured.has(email),
        })),
      },
      { headers: privateHeaders },
    );
  } catch (error) {
    const response = failure(error);
    if (
      response.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("studio.owners.request", error, { request, status: response.status });
    return response;
  }
}

async function changeOwner(request: Request, grant: boolean) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: true });
    if (auth.response) return auth.response;
    const payload = await readBoundedJson<{ email?: unknown }>(request, 2048);
    const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return apiError("INVALID_EMAIL", "Enter a valid email address.");
    const db = getD1();
    if (!grant && email === auth.actor) {
      const other = await db
        .prepare(
          `SELECT 1 FROM organization_memberships WHERE ${activeOwners} AND user_email<>? LIMIT 1`,
        )
        .bind(email)
        .first();
      return other
        ? apiError("OWNER_SELF_REVOKE", "You cannot revoke your own membership.", 409)
        : apiError("LAST_OWNER", "The last active owner must keep access.", 409);
    }
    let change: D1PreparedStatement;
    if (grant) {
      const { data } = await directory().getUserList({ emailAddress: [email], limit: 2 });
      const account = data.map(customerFromClerkUser).find((user) => user?.email === email);
      if (!account)
        return apiError("ACCOUNT_UNAVAILABLE", "An active verified account is required.", 404);
      const tombstone = `deleted_${await sha256Hex(account.accountUserId)}`;
      if (
        await db
          .prepare("SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?)")
          .bind(account.accountUserId, tombstone)
          .first()
      )
        return apiError("ACCOUNT_UNAVAILABLE", "An active verified account is required.", 404);
      change = db
        .prepare(
          `INSERT INTO organization_memberships(id,organization_id,user_email,role,status)
        SELECT ?, 'org_tngo', ?, 'owner', 'active' WHERE ${currentActor}
        AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?))
        ON CONFLICT(organization_id,user_email) DO UPDATE SET role='owner', status='active'
        WHERE organization_memberships.status<>'active' OR organization_memberships.role NOT IN ('owner','platform_owner')`,
        )
        .bind(crypto.randomUUID(), email, auth.actor, account.accountUserId, tombstone);
    } else {
      change = db
        .prepare(
          `UPDATE organization_memberships SET status='revoked' WHERE ${activeOwners}
        AND user_email=? AND user_email<>? AND ${currentActor}
        AND (SELECT COUNT(*) FROM organization_memberships WHERE ${activeOwners})>1`,
        )
        .bind(email, auth.actor, auth.actor);
    }
    // D1 executes a batch as one transaction. A failed audit rolls back the membership change.
    const audit = db
      .prepare(
        `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
      SELECT ?,organization_id,?,?,'organization_membership',id,?,'{}' FROM organization_memberships
      WHERE organization_id='org_tngo' AND user_email=? AND changes()=1`,
      )
      .bind(
        crypto.randomUUID(),
        await sha256Hex(auth.actor),
        grant ? "owner.granted" : "owner.revoked",
        crypto.randomUUID(),
        email,
      );
    const [result] = await db.batch([change, audit]);
    if (!result.meta.changes) {
      const current = await requireStudioOwner(request, { sameOrigin: true });
      if (current.response) return current.response;
      const row = await db
        .prepare(`SELECT status FROM organization_memberships WHERE ${ownerRows} AND user_email=?`)
        .bind(email)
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
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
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
