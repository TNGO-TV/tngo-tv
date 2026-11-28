import { logError } from "./log";
import {
  COMMERCIAL_POLICY_ID,
  CommerceError,
  allocateGrossRevenue,
  commercialPolicySummary,
} from "../domain/commerce-policy";
import {
  createCommittedAcademyOrderSource,
  nativeAcademyOrderSourceSha256,
  NATIVE_ACADEMY_ORDER_SOURCE_QUERY,
  type NativeAcademyOrderSource,
} from "./academy-order-source";
import { ownerIdentityAllowed } from "./customer-context";
import { sha256Hex } from "./crypto";

type Database = D1Database | D1DatabaseSession;
export const ACCOUNTING_PREPARATION_TOPIC = "tngo.accounting.prepare.inactive";
const ACTION = "commerce.accounting.prepared";
const ENTITY = "commerce_accounting_preparation";
const ownerSql = `EXISTS (SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo'
  AND user_email=? AND status='active' AND role IN ('owner','platform_owner'))`;
const idValid = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/.test(value);
const shaValid = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const canonical = (value: unknown): string => JSON.stringify(value);
function serverOnly() {
  if (typeof window !== "undefined") throw new CommerceError("SERVER_ONLY", 403);
}

export type AccountingPreparation = {
  schemaVersion: 1;
  id: string;
  organizationId: "org_tngo";
  companyId: 1;
  websiteId: 1;
  policyId: typeof COMMERCIAL_POLICY_ID;
  source: NativeAcademyOrderSource;
  allocation: ReturnType<typeof allocateGrossRevenue>;
  settlement: "unreleased" | "held" | "refunded";
  accountingAuthority: "tngo";
  remotePosting: "not_requested";
  mode: "test";
  preparedAt: string;
};
type PrepareInput = {
  action: "prepare";
  orderId: string;
  sourceVersion: number;
  sourceSha256: string;
  preparationScope: string;
};

async function requireOwner(db: Database, actor: string, accountUserId: string) {
  serverOnly();
  if (
    !idValid(accountUserId) ||
    !ownerIdentityAllowed(actor, accountUserId) ||
    !(await db.prepare(`SELECT 1 AS allowed WHERE ${ownerSql}`).bind(actor).first())
  )
    throw new CommerceError("OWNER_REQUIRED", 403);
}
async function preparationScope(actor: string, accountUserId: string) {
  return sha256Hex(canonical(["tngo-commerce-owner-v1", "org_tngo", 1, 1, actor, accountUserId]));
}
function parseInput(value: unknown): PrepareInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new CommerceError("INVALID_PREPARATION");
  const item = value as Record<string, unknown>;
  if (
    Object.keys(item).sort().join(" ") !==
      "action orderId preparationScope sourceSha256 sourceVersion" ||
    item.action !== "prepare" ||
    !idValid(item.orderId) ||
    !shaValid(item.sourceSha256) ||
    !shaValid(item.preparationScope) ||
    !Number.isSafeInteger(item.sourceVersion) ||
    Number(item.sourceVersion) < 3
  )
    throw new CommerceError("INVALID_PREPARATION");
  return item as PrepareInput;
}
function financialState(source: NativeAcademyOrderSource) {
  return {
    allocation: allocateGrossRevenue(
      "course",
      source.amountMinor,
      source.refundedMinor ?? (source.nativePaymentStatus === "refunded" ? source.amountMinor : 0),
    ),
    settlement:
      source.nativePaymentStatus === "disputed"
        ? ("held" as const)
        : source.nativePaymentStatus === "refunded"
          ? ("refunded" as const)
          : ("unreleased" as const),
  };
}
async function recordId(source: NativeAcademyOrderSource) {
  return (
    "commerce_" +
    (await sha256Hex(
      canonical(["org_tngo", 1, 1, COMMERCIAL_POLICY_ID, source.orderId, source.sourceVersion]),
    ))
  );
}
async function readReceipt(db: Database, id: string): Promise<AccountingPreparation | null> {
  const row = await db
    .prepare(
      `SELECT o.payload_json AS payload FROM outbox_events o JOIN audit_events a
    ON a.id=o.id AND a.organization_id=o.organization_id AND a.entity_id=o.aggregate_id AND a.payload_json=o.payload_json
    WHERE o.id=? AND o.organization_id='org_tngo' AND o.topic=? AND o.aggregate_type=?
      AND a.action=? AND a.entity_type=?`,
    )
    .bind(id, ACCOUNTING_PREPARATION_TOPIC, ENTITY, ACTION, ENTITY)
    .first<{ payload: string }>();
  if (!row) return null;
  try {
    const record = JSON.parse(row.payload) as AccountingPreparation;
    if (
      Object.keys(record).sort().join(" ") !==
        "accountingAuthority allocation companyId id mode organizationId policyId preparedAt remotePosting schemaVersion settlement source websiteId" ||
      record.schemaVersion !== 1 ||
      record.id !== id ||
      record.organizationId !== "org_tngo" ||
      record.companyId !== 1 ||
      record.websiteId !== 1 ||
      record.policyId !== COMMERCIAL_POLICY_ID ||
      record.accountingAuthority !== "tngo" ||
      record.remotePosting !== "not_requested" ||
      record.mode !== "test" ||
      typeof record.preparedAt !== "string" ||
      new Date(record.preparedAt).toISOString() !== record.preparedAt ||
      record.source.organizationId !== "org_tngo" ||
      record.source.companyId !== 1 ||
      record.source.websiteId !== 1 ||
      record.source.currency !== "USD" ||
      record.source.mode !== "test" ||
      record.source.provider !== "stripe" ||
      !["paid", "refunded", "disputed"].includes(record.source.nativePaymentStatus) ||
      (await nativeAcademyOrderSourceSha256(record.source)) !== record.source.sourceSha256 ||
      (await recordId(record.source)) !== id ||
      canonical(record.allocation) !== canonical(financialState(record.source).allocation) ||
      record.settlement !== financialState(record.source).settlement
    )
      throw new Error();
    return record;
  } catch (error) {
    if (error instanceof SyntaxError) error.message = "Invalid stored JSON";
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.accounting.receipt", error, { status: 503 });
    throw new CommerceError("ACCOUNTING_RECEIPT_INVALID", 503);
  }
}

/** Local reconciliation evidence only: no invoice, journal posting or payout is made here. */
export async function getCommerceAccountingDashboard(
  db: Database,
  actor: string,
  accountUserId: string,
) {
  await requireOwner(db, actor, accountUserId);
  const rows = await db
    .prepare(
      `SELECT id FROM academy_checkout_orders WHERE organization_id='org_tngo'
    AND provider='stripe' AND mode='test' AND currency='USD' AND status IN ('paid','refunded','disputed')
    ORDER BY updated_at DESC,id LIMIT 51`,
    )
    .all<{ id: string }>();
  const reader = createCommittedAcademyOrderSource({ db });
  const orders = [];
  for (const row of (rows.results ?? []).slice(0, 50)) {
    const source = await reader.get(row.id);
    if (!source) continue;
    const receipt = await readReceipt(db, await recordId(source));
    orders.push({
      orderId: source.orderId,
      courseId: source.courseId,
      sourceVersion: source.sourceVersion,
      sourceSha256: source.sourceSha256,
      status: source.nativePaymentStatus,
      ...financialState(source),
      receiptId: receipt?.id ?? null,
      preparedAt: receipt?.preparedAt ?? null,
    });
  }
  return {
    policy: commercialPolicySummary(),
    organizationId: "org_tngo",
    companyId: 1,
    websiteId: 1,
    preparationScope: await preparationScope(actor, accountUserId),
    orders,
    hasMore: (rows.results ?? []).length > 50,
    remotePosting: "not_requested" as const,
  };
}
export type CommerceAccountingDashboard = Awaited<
  ReturnType<typeof getCommerceAccountingDashboard>
>;

export async function prepareCommerceAccounting(
  db: Database,
  value: unknown,
  actor: string,
  accountUserId: string,
) {
  const input = parseInput(value);
  await requireOwner(db, actor, accountUserId);
  if (input.preparationScope !== (await preparationScope(actor, accountUserId)))
    throw new CommerceError("PREPARATION_SCOPE_CHANGED", 409);
  const reader = createCommittedAcademyOrderSource({ db });
  const source = await reader.get(input.orderId);
  if (!source) throw new CommerceError("ORDER_EVIDENCE_UNAVAILABLE", 409);
  if (source.sourceVersion !== input.sourceVersion || source.sourceSha256 !== input.sourceSha256)
    throw new CommerceError("ORDER_CHANGED", 409);
  const id = await recordId(source);
  const replay = async () => {
    const receipt = await readReceipt(db, id);
    if (!receipt) return null;
    if (receipt.source.sourceSha256 !== source.sourceSha256)
      throw new CommerceError("PREPARATION_CONFLICT", 409);
    return { receipt, replayed: true };
  };
  const previous = await replay();
  if (previous) return previous;
  const refundProof = await db
    .prepare(NATIVE_ACADEMY_ORDER_SOURCE_QUERY)
    .bind(source.orderId)
    .first<{ refundEvidence: string; partialRefundCount: number }>();
  if (
    !refundProof ||
    (source.refundEvidenceSha256 !== undefined
      ? (await sha256Hex(refundProof.refundEvidence)) !== source.refundEvidenceSha256
      : refundProof.partialRefundCount !== 0)
  )
    throw new CommerceError("ORDER_CHANGED", 409);
  const receipt: AccountingPreparation = {
    schemaVersion: 1,
    id,
    organizationId: "org_tngo",
    companyId: 1,
    websiteId: 1,
    policyId: COMMERCIAL_POLICY_ID,
    source,
    ...financialState(source),
    accountingAuthority: "tngo",
    remotePosting: "not_requested",
    mode: "test",
    preparedAt: new Date().toISOString(),
  };
  const payload = canonical(receipt);
  // Reuse the committed-order query inside each conditional write. This checks
  // payment/refund/dispute proof again in the same atomic batch as the receipt.
  const guard = `${ownerSql} AND EXISTS (SELECT 1 FROM (${NATIVE_ACADEMY_ORDER_SOURCE_QUERY}) current_source
    WHERE sourceVersion=? AND amountMinor=? AND accountUserId=? AND courseId=? AND createRequestSha256=?
      AND nativePaymentStatus=? AND paidProof=1 AND refundEvidence=?
      AND strftime('%Y-%m-%dT%H:%M:%fZ',paidAt)=?
      AND strftime('%Y-%m-%dT%H:%M:%fZ',updatedAt)=?
      AND ((nativePaymentStatus='paid' AND refundedAt IS NULL AND disputedAt IS NULL)
        OR (nativePaymentStatus='refunded' AND refundProof=1 AND strftime('%Y-%m-%dT%H:%M:%fZ',refundedAt)=?)
        OR (nativePaymentStatus='disputed' AND disputeProof=1 AND refundedAt IS NULL AND strftime('%Y-%m-%dT%H:%M:%fZ',disputedAt)=?)))`;
  const args = [
    actor,
    source.orderId,
    source.sourceVersion,
    source.amountMinor,
    source.accountUserId,
    source.courseId,
    source.createRequestSha256,
    source.nativePaymentStatus,
    refundProof.refundEvidence,
    source.paidAt,
    source.updatedAt,
    source.refundedAt,
    source.disputedAt,
  ];
  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json)
        SELECT ?,'org_tngo',?,?,?,?,?,? WHERE ${guard}`,
        )
        .bind(id, actor, ACTION, ENTITY, id, id, payload, ...args),
      db
        .prepare(
          `INSERT INTO outbox_events(id,organization_id,topic,aggregate_type,aggregate_id,payload_json,available_at)
        SELECT ?,'org_tngo',?,?,?,?,? WHERE ${guard}
        AND EXISTS(SELECT 1 FROM audit_events WHERE id=? AND organization_id='org_tngo' AND payload_json=?)`,
        )
        .bind(
          id,
          ACCOUNTING_PREPARATION_TOPIC,
          ENTITY,
          id,
          payload,
          receipt.preparedAt,
          ...args,
          id,
          payload,
        ),
      db
        .prepare(
          `SELECT CASE WHEN EXISTS(SELECT 1 FROM outbox_events o JOIN audit_events a
        ON a.id=o.id AND a.organization_id=o.organization_id AND a.payload_json=o.payload_json
        WHERE o.id=? AND o.organization_id='org_tngo' AND o.topic=? AND a.action=? AND o.payload_json=?)
        THEN 1 ELSE json_extract('incomplete accounting receipt','$') END AS complete`,
        )
        .bind(id, ACCOUNTING_PREPARATION_TOPIC, ACTION, payload),
    ]);
  } catch (error) {
    await requireOwner(db, actor, accountUserId);
    const latest = await reader.get(input.orderId);
    if (!latest || latest.sourceSha256 !== source.sourceSha256)
      throw new CommerceError("ORDER_CHANGED", 409);
    const recovered = await replay();
    if (recovered) return recovered;
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.accounting.prepare", error, { status: 503 });
    throw new CommerceError("ACCOUNTING_PREPARATION_UNAVAILABLE", 503);
  }
  return { receipt, replayed: false };
}
