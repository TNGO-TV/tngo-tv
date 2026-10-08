import { sha256Hex } from "./crypto";
import { nativeAcademyOrderSourceSha256, type NativeAcademyOrderSource } from "./odoo-academy-order-source";

// Server dependencies only. This module has no tenant transport, credentials,
// database writer, entitlement service, or arbitrary RPC dispatch capability.
export const ODOO_ORDER_RECORD_PREFIX = "integrations/odoo/academy-order-reconciliation/";
export const ODOO_ORDER_RECORD_MAX_BYTES = 32768;

export type OdooOrderMapping = {
  schemaVersion: 1; organizationId: "org_tngo"; companyId: 1; websiteId: 1;
  orderId: string; courseId: string; accountUserId: string;
  sourceVersion: number; sourceSha256: string; amountMinor: number;
  currency: "USD"; mode: "test"; productId: number; partnerId: number; revision: number;
};
type HoldCode = "SOURCE_CHANGED" | "SOURCE_UNAVAILABLE" | "MAPPING_CHANGED" | "NATIVE_NOT_PAID" | "NATIVE_PARTIALLY_REFUNDED" | "DESTINATION_NOT_DRAFT";
type ObservationScope = {
  companyId: 1; websiteId: 1; mode: "test"; externalReference: string;
  sourceSha256: string; mappingSha256: string;
};
export type OdooOrderObservation = ObservationScope & (
  { result: "not_found" } | {
    result: "found"; destinationOrderId: number; productId: number; partnerId: number;
    currency: "USD"; amountMinor: number;
    destinationState: "draft" | "sent" | "sale" | "done" | "cancel";
    invoiceStatus: "none" | "draft" | "posted" | "paid";
  }
);
export type OdooOrderProjectionRecord = {
  schemaVersion: 1; orderId: string; version: number; attemptId: string; externalReference: string;
  state: "prepared" | "outcome_unknown" | "reconciled" | "held";
  source: NativeAcademyOrderSource; mapping: OdooOrderMapping; mappingSha256: string;
  observedSource: NativeAcademyOrderSource | null;
  holdCode: HoldCode | null; destination: OdooOrderObservation | null;
  createdAt: string; updatedAt: string; begunAt: string | null; reconciledAt: string | null;
};
/** Inert business operation, not JSON-RPC parameters or an executable client. */
export type OdooDraftOrderPlan = {
  operation: "create_draft_order"; model: "sale.order"; method: "create";
  companyId: 1; websiteId: 1; mode: "test"; currency: "USD"; state: "draft";
  attemptId: string; externalReference: string; sourceSha256: string; mappingSha256: string;
  nativeOrderId: string; nativeCourseId: string; nativeAccountUserId: string;
  nativePaymentStatus: "paid"; partnerId: number;
  line: { productId: number; quantity: 1; unitPriceMinor: number };
};
export type OdooOrderProjectionReceipt = { record: OdooOrderProjectionRecord; replayed: boolean };
export type OdooOrderBeginInput = { orderId: string; attemptId: string; expectedVersion: number };
export type OdooOrderReconcileInput = OdooOrderBeginInput & { observation: OdooOrderObservation };

export class OdooOrderProjectionError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
}

const SOURCE_KEYS = "schemaVersion organizationId companyId websiteId orderId courseId accountUserId sourceVersion sourceSha256 createRequestSha256 amountMinor currency provider mode nativePaymentStatus paidAt refundedAt disputedAt createdAt updatedAt";
const MAPPING_KEYS = "schemaVersion organizationId companyId websiteId orderId courseId accountUserId sourceVersion sourceSha256 amountMinor currency mode productId partnerId revision";
const RECORD_KEYS = "schemaVersion orderId version attemptId externalReference state source mapping mappingSha256 observedSource holdCode destination createdAt updatedAt begunAt reconciledAt";
const OBSERVATION_KEYS = "companyId websiteId mode externalReference sourceSha256 mappingSha256 result";
const identity = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value);
const nativeIdentity = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200 && value === value.trim() && !/[\u0000-\u0020\u007f]/.test(value);
const digest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const positive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
const timestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
function serverOnly() { if (typeof window !== "undefined") throw new OdooOrderProjectionError("SERVER_ONLY", 403); }
const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
function canonical(value: unknown): string {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
function exact(value: unknown, keys: string, code: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).sort().join(" ") !== keys.split(" ").sort().join(" ")) {
    throw new OdooOrderProjectionError(code);
  }
}
function scope(value: Record<string, unknown>) {
  return value.companyId === 1 && value.websiteId === 1 && value.mode === "test";
}
function sameNativeIdentity(a: NativeAcademyOrderSource, b: NativeAcademyOrderSource) {
  return a.orderId === b.orderId && a.courseId === b.courseId && a.accountUserId === b.accountUserId
    && a.amountMinor === b.amountMinor && a.createRequestSha256 === b.createRequestSha256 && a.createdAt === b.createdAt;
}
async function validateSource(input: unknown): Promise<NativeAcademyOrderSource> {
  const hasRefund=Boolean(input&&typeof input==="object"&&!Array.isArray(input)
    &&("refundedMinor" in input||"refundEvidenceSha256" in input));
  exact(input, SOURCE_KEYS+(hasRefund?" refundedMinor refundEvidenceSha256":""), "SOURCE_INVALID");
  if(hasRefund&&(!positive(input.refundedMinor)||!digest(input.refundEvidenceSha256)
    ||Number(input.refundedMinor)>Number(input.amountMinor)
    ||(input.nativePaymentStatus==="refunded"?input.refundedMinor!==input.amountMinor:input.refundedMinor===input.amountMinor))){
    throw new OdooOrderProjectionError("SOURCE_INVALID");
  }
  if (!scope(input) || input.schemaVersion !== 1 || input.organizationId !== "org_tngo"
    || !nativeIdentity(input.orderId) || !nativeIdentity(input.courseId) || !nativeIdentity(input.accountUserId)
    || !positive(input.sourceVersion) || !positive(input.amountMinor) || input.currency !== "USD" || input.provider !== "stripe"
    || !digest(input.sourceSha256) || !digest(input.createRequestSha256)
    || typeof input.nativePaymentStatus !== "string" || !["paid", "refunded", "disputed"].includes(input.nativePaymentStatus)
    || !timestamp(input.createdAt) || !timestamp(input.updatedAt) || !timestamp(input.paidAt)
    || ![input.refundedAt, input.disputedAt].every(value => value === null || timestamp(value))
    || (input.nativePaymentStatus === "paid" && (input.refundedAt !== null || input.disputedAt !== null))
    || (input.nativePaymentStatus === "refunded" && input.refundedAt === null)
    || (input.nativePaymentStatus === "disputed" && (input.disputedAt === null || input.refundedAt !== null))) {
    throw new OdooOrderProjectionError("SOURCE_INVALID");
  }
  const source = structuredClone(input) as NativeAcademyOrderSource;
  if (await nativeAcademyOrderSourceSha256(source) !== source.sourceSha256) throw new OdooOrderProjectionError("SOURCE_INVALID");
  return source;
}
function validateMapping(input: unknown, source: NativeAcademyOrderSource): OdooOrderMapping {
  exact(input, MAPPING_KEYS, "MAPPING_INVALID");
  if (!scope(input) || input.schemaVersion !== 1 || input.organizationId !== "org_tngo"
    || !positive(input.productId) || !positive(input.partnerId) || !positive(input.revision)
    || input.orderId !== source.orderId || input.courseId !== source.courseId || input.accountUserId !== source.accountUserId
    || input.sourceVersion !== source.sourceVersion || input.sourceSha256 !== source.sourceSha256
    || input.amountMinor !== source.amountMinor || input.currency !== "USD") {
    throw new OdooOrderProjectionError("MAPPING_INVALID");
  }
  return structuredClone(input) as OdooOrderMapping;
}
async function keyFor(orderId: string) {
  if (!nativeIdentity(orderId)) throw new OdooOrderProjectionError("INVALID_REQUEST", 400);
  return `${ODOO_ORDER_RECORD_PREFIX}${await sha256Hex(orderId)}.json`;
}
async function referenceFor(orderId: string) { return `tngo:academy-order:${await sha256Hex(orderId)}`; }
function validateObservation(input: unknown, record: OdooOrderProjectionRecord): OdooOrderObservation {
  const found = !!input && typeof input === "object" && "result" in input && input.result === "found";
  exact(input, `${OBSERVATION_KEYS}${found ? " destinationOrderId productId partnerId currency amountMinor destinationState invoiceStatus" : ""}`, "OBSERVATION_INVALID");
  if (!scope(input) || input.externalReference !== record.externalReference
    || input.sourceSha256 !== record.source.sourceSha256 || input.mappingSha256 !== record.mappingSha256
    || (input.result !== "found" && input.result !== "not_found")
    || (found && (!positive(input.destinationOrderId) || input.productId !== record.mapping.productId
      || input.partnerId !== record.mapping.partnerId || input.currency !== "USD" || input.amountMinor !== record.source.amountMinor
      || typeof input.destinationState !== "string" || !["draft", "sent", "sale", "done", "cancel"].includes(input.destinationState)
      || typeof input.invoiceStatus !== "string" || !["none", "draft", "posted", "paid"].includes(input.invoiceStatus)))) {
    throw new OdooOrderProjectionError("OBSERVATION_INVALID");
  }
  return structuredClone(input) as OdooOrderObservation;
}
function draftPlan(record: OdooOrderProjectionRecord): OdooDraftOrderPlan {
  return {
    operation: "create_draft_order", model: "sale.order", method: "create",
    companyId: 1, websiteId: 1, mode: "test", currency: "USD", state: "draft",
    attemptId: record.attemptId, externalReference: record.externalReference,
    sourceSha256: record.source.sourceSha256, mappingSha256: record.mappingSha256,
    nativeOrderId: record.orderId, nativeCourseId: record.source.courseId, nativeAccountUserId: record.source.accountUserId,
    nativePaymentStatus: "paid", partnerId: record.mapping.partnerId,
    line: { productId: record.mapping.productId, quantity: 1, unitPriceMinor: record.source.amountMinor },
  };
}

export function createOdooOrderProjection(options: {
  bucket: Pick<R2Bucket, "get" | "put">;
  source: { get(orderId: string): Promise<NativeAcademyOrderSource | null> };
  mappings: { get(orderId: string): Promise<OdooOrderMapping | null> };
  now?: () => number;
}) {
  serverOnly();
  if (!options || Object.keys(options).some(key => !["bucket", "source", "mappings", "now"].includes(key))
    || typeof options.bucket?.get !== "function" || typeof options.bucket?.put !== "function"
    || typeof options.source?.get !== "function" || typeof options.mappings?.get !== "function"
    || (options.now !== undefined && typeof options.now !== "function")) {
    throw new OdooOrderProjectionError("CONFIGURATION_ERROR", 500);
  }
  const now = () => new Date((options.now ?? Date.now)()).toISOString();
  async function read(orderId: string) {
    serverOnly();
    const key = await keyFor(orderId);
    let object;
    try { object = await options.bucket.get(key); }
    catch { throw new OdooOrderProjectionError("STORAGE_UNAVAILABLE", 503); }
    if (!object) return null;
    try {
      if (!Number.isSafeInteger(object.size) || object.size < 1 || object.size > ODOO_ORDER_RECORD_MAX_BYTES
        || typeof object.etag !== "string" || object.etag.length < 1 || object.etag.length > 512) throw new Error("invalid");
      const input: unknown = await object.json();
      exact(input, RECORD_KEYS, "INVALID_STORED_RECORD");
      const record = input as OdooOrderProjectionRecord;
      if (record.schemaVersion !== 1 || record.orderId !== orderId || !positive(record.version)
        || !identity(record.attemptId) || record.externalReference !== await referenceFor(orderId)
        || !["prepared", "outcome_unknown", "reconciled", "held"].includes(record.state)
        || !timestamp(record.createdAt) || !timestamp(record.updatedAt)
        || ![record.begunAt, record.reconciledAt].every(value => value === null || timestamp(value))) throw new Error("invalid");
      await validateSource(record.source);
      if (record.source.orderId !== orderId) throw new Error("invalid");
      validateMapping(record.mapping, record.source);
      if (record.mappingSha256 !== await sha256Hex(canonical(record.mapping))) throw new Error("invalid");
      if (record.observedSource) {
        await validateSource(record.observedSource);
        if (!sameNativeIdentity(record.observedSource, record.source)
          || record.observedSource.sourceVersion < record.source.sourceVersion) throw new Error("invalid");
      }
      if (record.destination) validateObservation(record.destination, record);
      if ((record.state === "held") !== (record.holdCode !== null)
        || (record.holdCode !== null && !["SOURCE_CHANGED", "SOURCE_UNAVAILABLE", "MAPPING_CHANGED", "NATIVE_NOT_PAID", "NATIVE_PARTIALLY_REFUNDED", "DESTINATION_NOT_DRAFT"].includes(record.holdCode))
        || (record.state === "prepared" && (record.version !== 1 || record.begunAt !== null || record.destination !== null
          || record.reconciledAt !== null || record.source.nativePaymentStatus !== "paid" || (record.source.refundedMinor??0)>0 || !same(record.source, record.observedSource)))
        || (["outcome_unknown", "reconciled"].includes(record.state) && (!record.begunAt || record.version < 2))
        || (record.state === "outcome_unknown" && (record.reconciledAt !== null || record.destination?.result === "found"))
        || (record.state === "reconciled" && (!record.reconciledAt || record.destination?.result !== "found"
          || record.destination.destinationState !== "draft" || record.destination.invoiceStatus !== "none"))
        || (record.destination !== null && !record.begunAt)
        || ((record.destination?.result === "found") !== (record.reconciledAt !== null))
        || record.updatedAt < record.createdAt
        || (record.begunAt !== null && (record.begunAt < record.createdAt || record.begunAt > record.updatedAt || record.source.nativePaymentStatus !== "paid"))
        || (record.reconciledAt !== null && (!record.begunAt || record.reconciledAt < record.begunAt || record.reconciledAt > record.updatedAt))) throw new Error("invalid");
      return { record, etag: object.etag };
    } catch {
      throw new OdooOrderProjectionError("INVALID_STORED_RECORD", 503);
    }
  }
  async function write(record: OdooOrderProjectionRecord, etag: string | null) {
    if (etag !== null && (typeof etag !== "string" || etag.length < 1 || etag.length > 512)) {
      throw new OdooOrderProjectionError("INVALID_STORED_RECORD", 503);
    }
    const encoded = JSON.stringify(record);
    if (new TextEncoder().encode(encoded).byteLength > ODOO_ORDER_RECORD_MAX_BYTES) throw new OdooOrderProjectionError("RECORD_TOO_LARGE", 503);
    try {
      const result = await options.bucket.put(await keyFor(record.orderId), encoded, {
        onlyIf: etag === null ? new Headers({ "if-none-match": "*" }) : { etagMatches: etag },
        httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" },
      });
      if (!result) throw new OdooOrderProjectionError("WRITE_CONFLICT");
      if (typeof result.etag !== "string" || result.etag.length < 1 || result.etag.length > 512) {
        throw new OdooOrderProjectionError("STORAGE_UNAVAILABLE", 503);
      }
      return { record, etag: result.etag };
    } catch (error) {
      if (error instanceof OdooOrderProjectionError) throw error;
      throw new OdooOrderProjectionError("STORAGE_UNAVAILABLE", 503);
    }
  }
  async function sourceFor(orderId: string) {
    let source;
    try { source = await options.source.get(orderId); }
    catch { throw new OdooOrderProjectionError("SOURCE_UNAVAILABLE", 503); }
    if (!source) return null;
    const valid = await validateSource(source);
    if (valid.orderId !== orderId) throw new OdooOrderProjectionError("SOURCE_INVALID");
    return valid;
  }
  async function mappingFor(source: NativeAcademyOrderSource) {
    let mapping;
    try { mapping = await options.mappings.get(source.orderId); }
    catch { throw new OdooOrderProjectionError("MAPPING_UNAVAILABLE", 503); }
    return validateMapping(mapping, source);
  }
  async function currentStatus(record: OdooOrderProjectionRecord) {
    const source = await sourceFor(record.orderId);
    if (!source) return { holdCode: "SOURCE_UNAVAILABLE" as HoldCode, observedSource: record.observedSource };
    if (!sameNativeIdentity(source, record.source)
      || source.sourceVersion < (record.observedSource?.sourceVersion ?? record.source.sourceVersion)) {
      return { holdCode: "SOURCE_CHANGED" as HoldCode, observedSource: record.observedSource };
    }
    if (source.nativePaymentStatus !== "paid") return { holdCode: "NATIVE_NOT_PAID" as HoldCode, observedSource: source };
    if ((source.refundedMinor??0)>0) return { holdCode: "NATIVE_PARTIALLY_REFUNDED" as HoldCode, observedSource: source };
    if (source.sourceSha256 !== record.source.sourceSha256 || source.sourceVersion !== record.source.sourceVersion) {
      return { holdCode: "SOURCE_CHANGED" as HoldCode, observedSource: source };
    }
    let mapping;
    try { mapping = await mappingFor(source); }
    catch (error) {
      if (!(error instanceof OdooOrderProjectionError) || error.code !== "MAPPING_INVALID") throw error;
      return { holdCode: "MAPPING_CHANGED" as HoldCode, observedSource: source };
    }
    return { holdCode: same(mapping, record.mapping) ? null : "MAPPING_CHANGED" as HoldCode, observedSource: source };
  }
  async function hold(current: NonNullable<Awaited<ReturnType<typeof read>>>, status: Awaited<ReturnType<typeof currentStatus>>) {
    if (current.record.state === "held" && current.record.holdCode === status.holdCode
      && same(current.record.observedSource, status.observedSource)) return { record: current.record, replayed: true };
    const record: OdooOrderProjectionRecord = { ...current.record, state: "held", holdCode: status.holdCode ?? current.record.holdCode,
      observedSource: status.observedSource, version: current.record.version + 1, updatedAt: now() };
    await write(record, current.etag);
    return { record, replayed: false };
  }
  function inputFor(input: unknown, reconcile = false): OdooOrderBeginInput {
    serverOnly();
    exact(input, `orderId attemptId expectedVersion${reconcile ? " observation" : ""}`, "INVALID_REQUEST");
    if (!nativeIdentity(input.orderId) || !identity(input.attemptId) || !positive(input.expectedVersion)) throw new OdooOrderProjectionError("INVALID_REQUEST", 400);
    return input as OdooOrderBeginInput;
  }
  async function prepare(orderId: string): Promise<OdooOrderProjectionReceipt> {
    const current = await read(orderId);
    if (current) {
      const status = await currentStatus(current.record);
      if (status.holdCode) return hold(current, status);
      return { record: current.record, replayed: true };
    }
    const source = await sourceFor(orderId);
    if (!source) throw new OdooOrderProjectionError("SOURCE_UNAVAILABLE");
    const mapping = await mappingFor(source);
    const at = now();
    const holdCode:HoldCode|null=source.nativePaymentStatus!=="paid"?"NATIVE_NOT_PAID":(source.refundedMinor??0)>0?"NATIVE_PARTIALLY_REFUNDED":null;
    const record: OdooOrderProjectionRecord = {
      schemaVersion: 1, orderId, version: 1, attemptId: crypto.randomUUID(), externalReference: await referenceFor(orderId),
      state: holdCode===null ? "prepared" : "held", source, mapping,
      mappingSha256: await sha256Hex(canonical(mapping)), observedSource: source,
      holdCode, destination: null,
      createdAt: at, updatedAt: at, begunAt: null, reconciledAt: null,
    };
    await write(record, null);
    return { record, replayed: false };
  }
  async function begin(input: OdooOrderBeginInput): Promise<OdooOrderProjectionReceipt & { createPlan: OdooDraftOrderPlan | null }> {
    const request = inputFor(input);
    let current = await read(request.orderId);
    if (!current || current.record.attemptId !== request.attemptId) throw new OdooOrderProjectionError("ATTEMPT_CONFLICT");
    const status = await currentStatus(current.record);
    if (status.holdCode) return { ...await hold(current, status), createPlan: null };
    if (current.record.state !== "prepared") return { record: current.record, replayed: true, createPlan: null };
    if (request.expectedVersion !== current.record.version) throw new OdooOrderProjectionError("VERSION_CONFLICT");
    const at = now();
    current = await write({ ...current.record, state: "outcome_unknown", begunAt: at, updatedAt: at, version: current.record.version + 1 }, current.etag);
    // No cross-store transaction exists. Recheck after the durable begin; a
    // change or interrupted check leaves no authority to allocate again.
    const rechecked = await currentStatus(current.record);
    if (rechecked.holdCode) return { ...await hold(current, rechecked), createPlan: null };
    return { record: current.record, replayed: false, createPlan: draftPlan(current.record) };
  }
  async function reconcile(input: OdooOrderReconcileInput): Promise<OdooOrderProjectionReceipt> {
    const request = inputFor(input, true);
    const current = await read(request.orderId);
    if (!current || current.record.attemptId !== request.attemptId) throw new OdooOrderProjectionError("ATTEMPT_CONFLICT");
    if (!current.record.begunAt) throw new OdooOrderProjectionError("ATTEMPT_NOT_BEGUN");
    const observation = validateObservation(input.observation, current.record);
    const previous = current.record.destination;
    if (previous?.result === "found" && (observation.result !== "found" || previous.destinationOrderId !== observation.destinationOrderId)) {
      throw new OdooOrderProjectionError("DESTINATION_CONFLICT");
    }
    if (previous?.result === "found" && observation.result === "found"
      && ((previous.destinationState !== "draft" && observation.destinationState === "draft")
        || (["posted", "paid"].includes(previous.invoiceStatus) && ["none", "draft"].includes(observation.invoiceStatus)))) {
      throw new OdooOrderProjectionError("DESTINATION_CONFLICT");
    }
    const status = await currentStatus(current.record);
    if (same(previous, observation) && (!status.holdCode || current.record.holdCode === status.holdCode)
      && same(current.record.observedSource, status.observedSource)) return { record: current.record, replayed: true };
    if (request.expectedVersion !== current.record.version) throw new OdooOrderProjectionError("VERSION_CONFLICT");
    const notDraft = observation.result === "found" && (observation.destinationState !== "draft" || observation.invoiceStatus !== "none");
    const holdCode = status.holdCode ?? current.record.holdCode ?? (notDraft ? "DESTINATION_NOT_DRAFT" : null);
    const at = now();
    const record: OdooOrderProjectionRecord = {
      ...current.record, version: current.record.version + 1, updatedAt: at, observedSource: status.observedSource,
      state: holdCode ? "held" : observation.result === "found" ? "reconciled" : "outcome_unknown",
      holdCode, destination: observation, reconciledAt: observation.result === "found" ? at : current.record.reconciledAt,
    };
    await write(record, current.etag);
    return { record, replayed: false };
  }
  return Object.freeze({ get: async (orderId: string) => (await read(orderId))?.record ?? null, prepare, begin, reconcile });
}
