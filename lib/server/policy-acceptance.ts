import { logError } from "./log";
import { getD1 } from "../../db";
import { getCustomerContext } from "./customer-context";
import { requireSameOrigin } from "./request";
import { sha256Hex } from "./crypto";
import type { PolicyIdentity } from "../domain/policy-acceptance";

/** Unmounted shared handlers. Adapters pass a route slug, never an asserted actor/role. */
export type PolicyTarget =
  | { purpose: "account" }
  | {
      purpose: "creator";
      channelSlug: string;
      representedParty: { kind: "individual" | "organization"; legalName: string };
    };
type Document = PolicyIdentity & { title: string };
type Snapshot = {
  documents: Document[];
  wording: string;
  representedParty?: { kind: string; legalName: string };
  entityType?: "channel";
  entityId?: string;
};
type Presentation = {
  id: string;
  actor: string;
  purpose: string;
  scope: string;
  generation: number;
  release_id: string;
  template_version: string;
  snapshot: string;
  expires_at: string;
};
type Requirement = {
  generation: number;
  release_id: string | null;
  template_version: string | null;
  documents: string | null;
  content: string | null;
  published_at: string | null;
  template_purpose: string | null;
};
class PolicyError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
  }
}
function fail(code: string, status: number): never {
  throw new PolicyError(code, status);
}
function changed(): never {
  return fail("POLICY_PRESENTATION_CHANGED", 409);
}
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).sort().join() === [...keys].sort().join();
const nonempty = (v: unknown, max = 200): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max;
function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "cache-control": "private, no-store" } });
}
async function boundary(request: Request | undefined, action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    const status = error instanceof PolicyError ? error.status : 503;
    if (
      status >= 500 &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.policy.acceptance", error, { request, status });
    return reply(
      { error: error instanceof PolicyError ? error.code : "POLICY_UNAVAILABLE" },
      status,
    );
  }
}

// This SQL is reused inside the final write as well as on every replay. No legacy headers.
async function authority(target: PolicyTarget) {
  const context = getCustomerContext();
  const user = context?.user;
  if (
    !user ||
    typeof user.accountUserId !== "string" ||
    user.accountUserId.length > 200 ||
    !(
      (user.provider === "clerk" && /^clerk:user_[A-Za-z0-9]+$/.test(user.accountUserId)) ||
      (user.provider === "trigger" && /^trigger:[A-Za-z0-9._:-]{1,180}$/.test(user.accountUserId))

    )
  )
    fail("POLICY_SESSION_REQUIRED", 401);
  const db = getD1();
  if (target.purpose === "account")
    return {
      actor: user.accountUserId,
      scope: "account",
      sql: "1 = 1",
      args: [] as (string | number)[],
      snapshot: {},
    };
  const party = target.representedParty;
  if (
    !party ||
    !["individual", "organization"].includes(party.kind) ||
    !nonempty(party.legalName, 160) ||
    party.legalName.trim().length < 2 ||
    /[\u0000-\u001f]/.test(party.legalName)
  )
    fail("POLICY_INVALID_INPUT", 400);
  const sql = `EXISTS (SELECT 1 FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id AND w.organization_id=c.organization_id AND w.status='active'
    WHERE c.slug=? AND c.organization_id='org_tngo' AND (
      EXISTS (SELECT 1 FROM channel_memberships m WHERE m.channel_id=c.id AND m.organization_id=c.organization_id AND m.account_user_id=? AND m.status='active' AND m.role='brand_admin')
      OR (?=1 AND EXISTS (SELECT 1 FROM organization_memberships m WHERE m.organization_id=c.organization_id AND m.account_user_id=? AND m.status='active' AND m.role IN ('owner','platform_owner')))))`;
  const args = [
    target.channelSlug,
    user.accountUserId,
    context?.canUseOwnerMembership ? 1 : 0,
    user.accountUserId,
  ];
  const channel = await db
    .prepare(`SELECT id, organization_id FROM channels WHERE slug=? AND ${sql}`)
    .bind(target.channelSlug, ...args)
    .first<{ id: string; organization_id: string }>();
  if (!channel) fail("POLICY_SCOPE_FORBIDDEN", 403);
  return {
    actor: user.accountUserId,
    scope: JSON.stringify([channel.organization_id, channel.id]),
    sql: `${sql} AND EXISTS (SELECT 1 FROM channels WHERE slug=? AND id=? AND organization_id=?)`,
    args: [...args, target.channelSlug, channel.id, channel.organization_id],
    snapshot: {
      entityType: "channel" as const,
      entityId: channel.id,
      representedParty: { kind: party.kind, legalName: party.legalName.trim() },
    },
  };
}
async function requirement(purpose: string) {
  return getD1()
    .prepare(
      `SELECT r.*, l.documents, l.published_at, t.content, t.purpose AS template_purpose FROM policy_requirements r
    LEFT JOIN policy_releases l ON l.id=r.release_id LEFT JOIN policy_templates t ON t.version=r.template_version WHERE r.purpose=?`,
    )
    .bind(purpose)
    .first<Requirement>();
}
async function bundle(r: Requirement, purpose: string): Promise<Snapshot> {
  if (
    !r.release_id ||
    !r.template_version ||
    !r.published_at ||
    Date.parse(r.published_at) > Date.now() ||
    !Number.isFinite(Date.parse(r.published_at)) ||
    r.template_purpose !== purpose
  )
    changed();
  const docs: unknown = JSON.parse(r.documents!);
  const template: unknown = JSON.parse(r.content!);
  if (
    !Array.isArray(docs) ||
    !record(template) ||
    !nonempty(template.wording, 12000) ||
    !Array.isArray(template.items) ||
    template.items.length < 1 ||
    template.items.length > 4
  )
    changed();
  const documents: Document[] = [];
  for (const item of template.items) {
    if (
      !record(item) ||
      !exact(item, ["documentKey", "action"]) ||
      !nonempty(item.documentKey) ||
      !["terms", "privacy", "community", "copyright", "creators"].includes(item.documentKey) ||
      item.action !== (item.documentKey === "privacy" ? "acknowledge" : "assent")
    )
      changed();
    const matches = docs.filter((d) => record(d) && d.documentKey === item.documentKey);
    const doc = matches[0];
    if (
      matches.length !== 1 ||
      !record(doc) ||
      !nonempty(doc.version, 100) ||
      !nonempty(doc.title) ||
      !nonempty(doc.sha256, 64) ||
      !/^[a-f0-9]{64}$/.test(doc.sha256) ||
      !nonempty(doc.markdown, 200000) ||
      (await sha256Hex(doc.markdown)) !== doc.sha256
    )
      changed();
    documents.push({
      documentKey: item.documentKey,
      version: doc.version,
      sha256: doc.sha256,
      title: doc.title,
      action: item.action as Document["action"],
    });
  }
  if (new Set(documents.map((d) => d.documentKey)).size !== documents.length) changed();
  const keys = documents
    .map((d) => d.documentKey)
    .sort()
    .join();
  if (
    purpose === "creator"
      ? keys !== "community,creators,terms"
      : documents.some((d) => d.documentKey === "creators")
  )
    changed();
  return {
    documents: documents.sort((a, b) => a.documentKey.localeCompare(b.documentKey)),
    wording: template.wording,
  };
}

/** GET adapter: obtain represented party before creator review; changed party requires a fresh presentation. */
export function presentPolicyAcceptance(request: Request, target: PolicyTarget): Promise<Response> {
  return boundary(request, async () => {
    const a = await authority(target);
    const db = getD1();
    const r = await requirement(target.purpose);
    if (!r?.release_id) return reply({ required: false, presentation: null });
    const snapshot = { ...(await bundle(r, target.purpose)), ...a.snapshot };
    const id = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const result = await db
      .prepare(
        `INSERT INTO policy_presentations (id,actor,purpose,scope,generation,release_id,template_version,snapshot,expires_at)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM policy_requirements WHERE purpose=? AND generation=? AND release_id=? AND template_version=?) AND ${a.sql}
      AND (SELECT count(*) FROM policy_presentations WHERE actor=? AND expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))<30`,
      )
      .bind(
        id,
        a.actor,
        target.purpose,
        a.scope,
        r.generation,
        r.release_id,
        r.template_version,
        JSON.stringify(snapshot),
        expiresAt,
        target.purpose,
        r.generation,
        r.release_id,
        r.template_version,
        ...a.args,
        a.actor,
      )
      .run();
    if (!result.meta.changes) {
      await authority(target);
      const current = await requirement(target.purpose);
      if (current?.generation !== r.generation) changed();
      fail("POLICY_RETRY_LIMIT", 429);
    }
    return reply({
      required: true,
      presentation: {
        presentationId: id,
        accountUserId: a.actor,
        templateVersion: r.template_version,
        published: true,
        expiresAt,
        ...snapshot,
      },
    });
  });
}

/** POST adapter: parse only here, preserve this response/status and retry identity. */
export function submitPolicyAcceptance(request: Request, target: PolicyTarget): Promise<Response> {
  return boundary(request, async () => {
    const a = await authority(target);
    if (requireSameOrigin(request)) fail("POLICY_ORIGIN_FORBIDDEN", 403);
    const text = await request.text();
    if (text.length > 16000) fail("POLICY_INVALID_INPUT", 400);
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      fail("POLICY_INVALID_INPUT", 400);
    }
    if (
      !record(value) ||
      !exact(
        value,
        target.purpose === "account"
          ? ["presentationId", "idempotencyKey", "items"]
          : [
              "presentationId",
              "idempotencyKey",
              "items",
              "templateVersion",
              "entityType",
              "entityId",
              "representedParty",
              "capacityConfirmed",
              "authorityConfirmed",
            ],
      ) ||
      !nonempty(value.presentationId, 100) ||
      !nonempty(value.idempotencyKey, 100) ||
      !/^[A-Za-z0-9_-]{16,100}$/.test(value.idempotencyKey) ||
      !Array.isArray(value.items) ||
      value.items.length < 1 ||
      value.items.length > 4
    )
      fail("POLICY_INVALID_INPUT", 400);
    const items = value.items
      .map((item) => {
        if (
          !record(item) ||
          !exact(item, ["documentKey", "version", "sha256", "action", "confirmed"]) ||
          item.confirmed !== true ||
          !nonempty(item.documentKey) ||
          !nonempty(item.version, 100) ||
          !nonempty(item.sha256, 64) ||
          !["assent", "acknowledge"].includes(String(item.action))
        )
          fail("POLICY_INVALID_INPUT", 400);
        return {
          documentKey: item.documentKey,
          version: item.version,
          sha256: item.sha256,
          action: item.action,
          confirmed: true,
        };
      })
      .sort((x, y) => x.documentKey.localeCompare(y.documentKey));
    if (new Set(items.map((i) => i.documentKey)).size !== items.length)
      fail("POLICY_INVALID_INPUT", 400);
    if (
      target.purpose === "creator" &&
      (value.capacityConfirmed !== true ||
        value.authorityConfirmed !== true ||
        value.entityType !== "channel" ||
        value.entityId !== a.snapshot.entityId ||
        !record(value.representedParty) ||
        !exact(value.representedParty, ["kind", "legalName"]) ||
        value.representedParty.kind !== a.snapshot.representedParty?.kind ||
        value.representedParty.legalName !== a.snapshot.representedParty?.legalName)
    )
      fail("POLICY_SCOPE_FORBIDDEN", 403);
    const canonical = JSON.stringify({
      purpose: target.purpose,
      scope: a.scope,
      presentationId: value.presentationId,
      items,
      ...a.snapshot,
      templateVersion: value.templateVersion ?? null,
      capacityConfirmed: value.capacityConfirmed ?? null,
      authorityConfirmed: value.authorityConfirmed ?? null,
    });
    const digest = await sha256Hex(canonical);
    const db = getD1();
    const replay = async () =>
      db
        .prepare(
          "SELECT request_digest,response FROM policy_receipt_batches WHERE actor=? AND idempotency_key=?",
        )
        .bind(a.actor, value.idempotencyKey)
        .first<{ request_digest: string; response: string }>();
    const saved = await replay();
    if (saved) {
      if (saved.request_digest !== digest) fail("POLICY_IDEMPOTENCY_CONFLICT", 409);
      return reply(JSON.parse(saved.response));
    }
    const p = await db
      .prepare("SELECT * FROM policy_presentations WHERE id=?")
      .bind(value.presentationId)
      .first<Presentation>();
    if (!p || p.actor !== a.actor || p.scope !== a.scope || p.purpose !== target.purpose)
      fail("POLICY_SCOPE_FORBIDDEN", 403);
    const snapshot: Snapshot = JSON.parse(p.snapshot);
    if (
      JSON.stringify(snapshot.representedParty) !== JSON.stringify(a.snapshot.representedParty) ||
      (target.purpose === "creator" && value.templateVersion !== p.template_version)
    )
      changed();
    const expected = snapshot.documents.map(({ documentKey, version, sha256, action }) => ({
      documentKey,
      version,
      sha256,
      action,
      confirmed: true,
    }));
    if (JSON.stringify(items) !== JSON.stringify(expected)) changed();
    const recordedAt = new Date().toISOString();
    const batchId = crypto.randomUUID();
    const response = {
      presentationId: p.id,
      accountUserId: a.actor,
      templateVersion: p.template_version,
      ...a.snapshot,
      ...(target.purpose === "creator"
        ? { capacityConfirmed: true, authorityConfirmed: true }
        : {}),
      receipts: snapshot.documents.map(({ documentKey, version, sha256, action }) => ({
        documentKey,
        version,
        sha256,
        action,
        id: crypto.randomUUID(),
        recordedAt,
      })),
    };
    // The AFTER INSERT trigger creates ALL document receipts in this same statement.
    // Unique actor/key arbitration never lets a losing request append to the winner.
    const result = await db
      .prepare(
        `INSERT INTO policy_receipt_batches (id,presentation_id,actor,idempotency_key,request_digest,response,recorded_at)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM policy_presentations p JOIN policy_requirements r ON r.purpose=p.purpose
        WHERE p.id=? AND p.actor=? AND p.scope=? AND p.snapshot=? AND p.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
        AND r.generation=p.generation AND r.release_id=p.release_id AND r.template_version=p.template_version)
      AND ${a.sql} AND NOT EXISTS (SELECT 1 FROM policy_receipt_batches WHERE presentation_id=? OR (actor=? AND idempotency_key=?))
      ON CONFLICT(actor,idempotency_key) DO NOTHING`,
      )
      .bind(
        batchId,
        p.id,
        a.actor,
        value.idempotencyKey,
        digest,
        JSON.stringify(response),
        recordedAt,
        p.id,
        a.actor,
        a.scope,
        p.snapshot,
        ...a.args,
        p.id,
        a.actor,
        value.idempotencyKey,
      )
      .run();
    if (result.meta.changes) return reply(response, 201);
    // Reauthorize after a contested write before returning any previously stored response.
    await authority(target);
    const winner = await replay();
    if (winner) {
      if (winner.request_digest !== digest) fail("POLICY_IDEMPOTENCY_CONFLICT", 409);
      return reply(JSON.parse(winner.response));
    }
    changed();
  });
}

/** Recheck before continuation; a historical idempotent replay is never current authorization. */
export function policyAcceptanceStatus(target: PolicyTarget): Promise<Response> {
  return boundary(undefined, async () => {
    const a = await authority(target);
    const row = await getD1()
      .prepare(
        `SELECT r.release_id, r.generation, EXISTS (
      SELECT 1 FROM policy_presentations p JOIN policy_receipt_batches b ON b.presentation_id=p.id
      WHERE p.actor=? AND p.scope=? AND p.purpose=r.purpose AND p.generation=r.generation
      AND p.release_id=r.release_id AND p.template_version=r.template_version
      AND json_extract(p.snapshot,'$.representedParty.kind') IS ? AND json_extract(p.snapshot,'$.representedParty.legalName') IS ?
    ) AS accepted FROM policy_requirements r WHERE r.purpose=?`,
      )
      .bind(
        a.actor,
        a.scope,
        a.snapshot.representedParty?.kind ?? null,
        a.snapshot.representedParty?.legalName ?? null,
        target.purpose,
      )
      .first<{ release_id: string | null; generation: number; accepted: number }>();
    return reply({
      required: !!row?.release_id,
      current: !row?.release_id || !!row.accepted,
      generation: row?.generation ?? null,
    });
  });
}
