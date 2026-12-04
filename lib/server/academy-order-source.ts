import { logError } from "./log";
import { sha256Hex } from "./crypto";

export type NativeAcademyPaymentStatus =
  "creating" | "open" | "processing" | "paid" | "expired" | "failed" | "refunded" | "disputed";

export type NativeAcademyOrderSource = {
  schemaVersion: 1;
  organizationId: "org_tngo";
  companyId: 1;
  websiteId: 1;
  orderId: string;
  courseId: string;
  accountUserId: string;
  sourceVersion: number;
  sourceSha256: string;
  createRequestSha256: string;
  amountMinor: number;
  refundedMinor?: number;
  refundEvidenceSha256?: string;
  currency: "USD";
  provider: "stripe";
  mode: "test";
  nativePaymentStatus: NativeAcademyPaymentStatus;
  paidAt: string | null;
  refundedAt: string | null;
  disputedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type NativeSourceFields = Omit<NativeAcademyOrderSource, "sourceSha256">;

/** Explicit field order excludes the digest itself and any transport-only fields. */
export function canonicalNativeAcademyOrderSource(source: NativeSourceFields): string {
  return JSON.stringify({
    schemaVersion: source.schemaVersion,
    organizationId: source.organizationId,
    companyId: source.companyId,
    websiteId: source.websiteId,
    orderId: source.orderId,
    courseId: source.courseId,
    accountUserId: source.accountUserId,
    sourceVersion: source.sourceVersion,
    createRequestSha256: source.createRequestSha256,
    amountMinor: source.amountMinor,
    currency: source.currency,
    provider: source.provider,
    mode: source.mode,
    nativePaymentStatus: source.nativePaymentStatus,
    paidAt: source.paidAt,
    refundedAt: source.refundedAt,
    disputedAt: source.disputedAt,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    ...(source.refundedMinor === undefined
      ? {}
      : { refundedMinor: source.refundedMinor, refundEvidenceSha256: source.refundEvidenceSha256 }),
  });
}

export function nativeAcademyOrderSourceSha256(source: NativeSourceFields): Promise<string> {
  return sha256Hex(canonicalNativeAcademyOrderSource(source));
}

// Each proof must be the committed terminal event for this exact order and
// lifecycle timestamp. The single statement observes order and proofs together.
const appliedProof = `
  e.organization_id = o.organization_id AND e.checkout_order_id = o.id
  AND e.provider = 'stripe' AND e.mode = 'test' AND e.livemode = 0
  AND e.status = 'applied' AND e.version = 2
  AND length(e.payload_sha256) = 64 AND e.payload_sha256 NOT GLOB '*[^0-9a-f]*'
  AND julianday(e.received_at) IS NOT NULL
  AND julianday(e.processed_at) >= julianday(e.received_at)`;

const academyRefundEvidenceQuery = `SELECT e.object_id AS refundId,e.payload_sha256 AS payloadSha256,a.payload_json AS payload
 FROM academy_payment_events e LEFT JOIN audit_events a
 ON a.id='audit_stripe_'||e.event_id AND a.organization_id=e.organization_id
 AND a.entity_id=e.checkout_order_id AND a.entity_type='academy_checkout_order'
 AND a.request_id='stripe:'||e.event_id AND a.actor_email='stripe:test'
 AND a.action IN ('academy.checkout.partially_refunded','academy.checkout.refunded')
 WHERE e.organization_id=o.organization_id AND e.checkout_order_id=o.id
 AND e.provider='stripe' AND e.mode='test' AND e.livemode=0 AND e.status='applied' AND e.version=2
 AND e.event_type IN ('refund.created','refund.updated')
 AND e.outcome_code IN ('partial_refund_recorded','full_refund_revoked')
 ORDER BY e.event_id LIMIT 1001`;

export const NATIVE_ACADEMY_ORDER_SOURCE_QUERY = `SELECT
  o.id AS orderId, o.organization_id AS organizationId, o.course_id AS courseId,
  o.account_user_id AS accountUserId, o.version AS sourceVersion,
  o.create_request_sha256 AS createRequestSha256, o.price_minor AS amountMinor,
  o.currency, o.provider, o.mode, o.status AS nativePaymentStatus,
  o.paid_at AS paidAt, o.refunded_at AS refundedAt, o.disputed_at AS disputedAt,
  o.created_at AS createdAt, o.updated_at AS updatedAt,
  (SELECT count(*) FROM academy_payment_events e WHERE e.organization_id=o.organization_id AND e.checkout_order_id=o.id
    AND e.provider='stripe' AND e.mode='test' AND e.livemode=0 AND e.status='applied' AND e.version=2
    AND e.event_type IN ('refund.created','refund.updated') AND e.outcome_code='partial_refund_recorded') AS partialRefundCount,
  (SELECT json_group_array(json_object('refundId',refundId,'payloadSha256',payloadSha256,'payload',payload))
    FROM (${academyRefundEvidenceQuery})) AS refundEvidence,
  o.stripe_checkout_session_id AS sessionId, o.stripe_payment_intent_id AS paymentIntentId,
  EXISTS (SELECT 1 FROM academy_payment_events e WHERE ${appliedProof}
    AND e.event_type IN ('checkout.session.completed', 'checkout.session.async_payment_succeeded')
    AND e.object_id = o.stripe_checkout_session_id
    AND e.outcome_code = 'paid_entitlement_granted' AND e.processed_at = o.paid_at) AS paidProof,
  EXISTS (SELECT 1 FROM academy_payment_events e WHERE ${appliedProof}
    AND e.event_type IN ('refund.created', 'refund.updated')
    AND e.object_id GLOB 're_[A-Za-z0-9]*' AND substr(e.object_id, 4) NOT GLOB '*[^A-Za-z0-9]*'
    AND e.outcome_code = 'full_refund_revoked' AND e.processed_at = o.refunded_at) AS refundProof,
  EXISTS (SELECT 1 FROM academy_payment_events e WHERE ${appliedProof}
    AND ((e.event_type = 'charge.dispute.created' AND e.outcome_code = 'dispute_created')
      OR (e.event_type = 'charge.dispute.closed' AND e.outcome_code IN ('dispute_lost', 'dispute_won_held')))
    AND e.object_id GLOB 'dp_[A-Za-z0-9]*' AND substr(e.object_id, 4) NOT GLOB '*[^A-Za-z0-9]*'
    AND e.processed_at = o.disputed_at) AS disputeProof
FROM academy_checkout_orders o
WHERE o.organization_id = 'org_tngo' AND o.id = ?
  AND o.provider = 'stripe' AND o.mode = 'test' AND o.currency = 'USD'
  AND o.status IN ('paid', 'refunded', 'disputed')
LIMIT 1`;

function identity(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 200 &&
    value === value.trim() &&
    !/[\u0000-\u0020\u007f]/.test(value)
  );
}

function timestamp(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z?$/.test(value)
  )
    return false;
  const iso = value.replace(" ", "T").replace(/Z?$/, "Z");
  const millis = Date.parse(iso);
  return (
    Number.isFinite(millis) &&
    new Date(millis).toISOString() === (iso.length === 20 ? iso.slice(0, -1) + ".000Z" : iso)
  );
}

function millis(value: string): number {
  return Date.parse(value.replace(" ", "T").replace(/Z?$/, "Z"));
}

async function refundSourceFields(
  row: Record<string, unknown>,
): Promise<{ refundedMinor?: number; refundEvidenceSha256?: string } | null> {
  if (row.partialRefundCount === 0) return {};
  if (
    !Number.isSafeInteger(row.partialRefundCount) ||
    Number(row.partialRefundCount) < 1 ||
    typeof row.refundEvidence !== "string" ||
    row.refundEvidence.length > 1048576
  )
    return null;
  let records: unknown;
  try {
    records = JSON.parse(row.refundEvidence);
  } catch (error) {
    if (error instanceof SyntaxError) error.message = "Invalid stored JSON";
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.academy.refund-evidence", error);
    return null;
  }
  if (
    !Array.isArray(records) ||
    records.length > 1000 ||
    records.length < Number(row.partialRefundCount)
  )
    return null;
  const seen = new Set<string>();
  let refundedMinor = 0;
  for (const item of records) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.payload !== "string" ||
      typeof item.refundId !== "string" ||
      !/^re_[A-Za-z0-9]+$/.test(item.refundId) ||
      seen.has(item.refundId) ||
      typeof item.payloadSha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(item.payloadSha256)
    )
      return null;
    let p;
    try {
      p = JSON.parse(item.payload);
    } catch (error) {
      if (error instanceof SyntaxError) error.message = "Invalid stored JSON";
      if (!(error instanceof Error && error.name === "AbortError"))
        logError("payments.academy.refund-payload", error);
      return null;
    }
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      p.refundId !== item.refundId ||
      p.orderId !== row.orderId ||
      p.courseId !== row.courseId ||
      p.paymentIntentId !== row.paymentIntentId ||
      p.currency !== row.currency ||
      p.payloadSha256 !== item.payloadSha256 ||
      !Number.isSafeInteger(p.amountMinor) ||
      p.amountMinor <= 0 ||
      p.amountMinor > Number(row.amountMinor) - refundedMinor
    )
      return null;
    refundedMinor += p.amountMinor;
    seen.add(item.refundId);
  }
  if (
    refundedMinor <= 0 ||
    (row.nativePaymentStatus === "refunded"
      ? refundedMinor !== row.amountMinor
      : refundedMinor >= Number(row.amountMinor))
  )
    return null;
  return { refundedMinor, refundEvidenceSha256: await sha256Hex(row.refundEvidence) };
}

function validRow(row: Record<string, unknown>, orderId: string): boolean {
  if (
    row.orderId !== orderId ||
    row.organizationId !== "org_tngo" ||
    !identity(row.courseId) ||
    !identity(row.accountUserId) ||
    row.provider !== "stripe" ||
    row.mode !== "test" ||
    row.currency !== "USD" ||
    !Number.isSafeInteger(row.sourceVersion) ||
    Number(row.sourceVersion) < 3 ||
    !Number.isSafeInteger(row.amountMinor) ||
    Number(row.amountMinor) <= 0 ||
    typeof row.createRequestSha256 !== "string" ||
    !/^[0-9a-f]{64}$/.test(row.createRequestSha256) ||
    typeof row.sessionId !== "string" ||
    !/^cs_test_[A-Za-z0-9_]+$/.test(row.sessionId) ||
    typeof row.paymentIntentId !== "string" ||
    !/^pi_[A-Za-z0-9_]+$/.test(row.paymentIntentId) ||
    row.paidProof !== 1 ||
    !timestamp(row.paidAt) ||
    !timestamp(row.createdAt) ||
    !timestamp(row.updatedAt) ||
    millis(row.createdAt) > millis(row.paidAt) ||
    millis(row.paidAt) > millis(row.updatedAt)
  )
    return false;
  for (const [field, proof] of [
    ["refundedAt", "refundProof"],
    ["disputedAt", "disputeProof"],
  ]) {
    const value = row[field];
    if (
      value !== null &&
      (!timestamp(value) ||
        row[proof] !== 1 ||
        millis(value) < millis(row.paidAt) ||
        millis(value) > millis(row.updatedAt))
    )
      return false;
  }
  if (row.nativePaymentStatus === "paid") return row.refundedAt === null && row.disputedAt === null;
  if (row.nativePaymentStatus === "disputed")
    return row.refundedAt === null && row.disputedAt !== null;
  return (
    row.nativePaymentStatus === "refunded" &&
    row.refundedAt !== null &&
    (row.disputedAt === null ||
      millis(row.disputedAt as string) <= millis(row.refundedAt as string))
  );
}

/**
 * Use a trusted committed primary/causally consistent binding (first-primary in
 * the server facade). Pending/expired/failed orders are deliberately unavailable.
 * The original request hash is a stored immutable receipt: original course title
 * and commerce version are not retained, so it cannot be rebuilt from today's course.
 * Native UTC timestamps are exported as ISO strings after exact raw proof matching.
 */
export function createCommittedAcademyOrderSource(options: { db: Pick<D1Database, "prepare"> }) {
  if (typeof window !== "undefined") throw new Error("SERVER_ONLY");
  if (
    !options ||
    Object.keys(options).some((key) => key !== "db") ||
    typeof options.db?.prepare !== "function"
  ) {
    throw new Error("CONFIGURATION_ERROR");
  }
  const db = options.db;
  return Object.freeze({
    async get(orderId: string): Promise<NativeAcademyOrderSource | null> {
      if (typeof window !== "undefined") throw new Error("SERVER_ONLY");
      if (!identity(orderId)) throw new Error("INVALID_ARGUMENT");
      try {
        const row = await db
          .prepare(NATIVE_ACADEMY_ORDER_SOURCE_QUERY)
          .bind(orderId)
          .first<Record<string, unknown>>();
        if (!row || !validRow(row, orderId)) return null;
        const refunds = await refundSourceFields(row);
        if (refunds === null) return null;
        const fields: NativeSourceFields = {
          schemaVersion: 1,
          organizationId: "org_tngo",
          companyId: 1,
          websiteId: 1,
          orderId,
          courseId: row.courseId as string,
          accountUserId: row.accountUserId as string,
          sourceVersion: row.sourceVersion as number,
          createRequestSha256: row.createRequestSha256 as string,
          ...refunds,
          amountMinor: row.amountMinor as number,
          currency: "USD",
          provider: "stripe",
          mode: "test",
          nativePaymentStatus: row.nativePaymentStatus as NativeAcademyPaymentStatus,
          paidAt: new Date(millis(row.paidAt as string)).toISOString(),
          refundedAt:
            row.refundedAt === null
              ? null
              : new Date(millis(row.refundedAt as string)).toISOString(),
          disputedAt:
            row.disputedAt === null
              ? null
              : new Date(millis(row.disputedAt as string)).toISOString(),
          createdAt: new Date(millis(row.createdAt as string)).toISOString(),
          updatedAt: new Date(millis(row.updatedAt as string)).toISOString(),
        };
        return { ...fields, sourceSha256: await nativeAcademyOrderSourceSha256(fields) };
      } catch (error) {
        if (!(error instanceof Error && error.name === "AbortError"))
          logError("payments.academy.order-source", error, { status: 503 });
        throw new Error("SOURCE_FAILED");
      }
    },
  });
}
