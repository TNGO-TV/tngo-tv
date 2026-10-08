export type Refund = { operationId: string; orderId: string; version: number; phase: "reviewed" | "native_claimed" | "provider_observed" | "accounting_verified"; providerStatus: string | null; pending: boolean; retryAvailable?: boolean; mode: "test" };
export type Accounting = { accountingVerified: true; orderVersion: number; status: "refunded" | "partially_refunded"; refundedMinor: number; currency: "USD"; held: boolean; mode: "test" };
export type Credit = { creditOperationId: string; refundOperationId: string; orderId: string; version: number; phase: "request_retained" | "draft_claimed" | "review_approved" | "applied" | "accounting_verified"; accounting?: Accounting; providerStatus: string; pending: boolean; retryAvailable?: boolean; requiresDraftReview: boolean; mode: "test"; draftReview?: { snapshotSha256: string; snapshot: Snapshot } };
export type InvoiceLine = { lineKey: string; description: string; quantity: number; unitPriceMinor: number; discountPercent: number; subtotalMinor: number; taxMinor: number; totalMinor: number };
export type Preview = { refundOperationId: string; refundVersion: number; preview: { sourceFingerprint: string; currency: "USD"; refundAmountMinor: number; invoice: { number: string; date: string; totalMinor: number }; lines: InvoiceLine[]; requiresAllocationReview: true; requiresDraftReview: true } };
export type SnapshotLine = [number, number | null, number, string, number, number, number, number[], number[], number, number];
export type JournalLine = [number, string, number | null, number | null, "USD", number, number, number | null, number | null];
export type Snapshot = [number, number, number, "USD", "out_refund", number, number, string, string, string, number, number, number, SnapshotLine[], JournalLine[]];
const object = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
export const appId = (v: string, kind: "order" | "refund" | "credit") => new RegExp("^" + ({order:"merch_",refund:"merch_refund_",credit:"merch_credit_"}[kind]) + "[a-f0-9]{64}$").test(v);
export const accountId = (v: string) => /^clerk:user_[A-Za-z0-9]{1,180}$/.test(v);
const hash = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const positive = (v: unknown): v is number => Number.isSafeInteger(v) && Number(v) > 0;
const minor = (v: unknown): v is number => Number.isSafeInteger(v) && Math.abs(Number(v)) <= 99999999;
const relation = (v: unknown) => v === null || positive(v);
const text = (v: unknown, max = 2048): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
export const validDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const quantity = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 1000000 && Math.abs(v * 1000000 - Math.round(v * 1000000)) <= .000001;
const percent = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
const ids = (v: unknown) => Array.isArray(v) && v.length <= 100 && v.every(positive) && new Set(v).size === v.length;
export const money = (v: number) => new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(v / 100);
export function amount(value: string) { if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return null; const [whole, fraction = ""] = value.split("."); const n = Number(whole) * 100 + Number(fraction.padEnd(2,"0")); return minor(n) ? n : null; }
export function refundResponse(value: unknown): Refund | null {
 if (!object(value) || typeof value.operationId !== "string" || !appId(value.operationId,"refund") || typeof value.orderId !== "string" || !appId(value.orderId,"order") || !positive(value.version) || !["reviewed","native_claimed","provider_observed","accounting_verified"].includes(String(value.phase)) || !(value.providerStatus === null || ["pending","requires_action","succeeded","failed","canceled"].includes(String(value.providerStatus))) || typeof value.pending !== "boolean" || value.mode !== "test") return null;
 if (value.retryAvailable !== undefined && typeof value.retryAvailable !== "boolean" || value.retryAvailable === true && !value.pending) return null;
 return value as Refund;
}
/** Presentation validation follows the native credit snapshot tuple. Native IDs
 * are displayed as read-only references; no native selector enters an API write. */
export function snapshotResponse(v: unknown): Snapshot | null {
 if (!Array.isArray(v) || v.length !== 15 || !positive(v[0]) || v[1] !== 1 || !positive(v[2]) || v[3] !== "USD" || v[4] !== "out_refund" || !positive(v[5]) || v[0] === v[5] || !positive(v[6]) || !validDate(v[7]) || !validDate(v[8]) || !text(v[9],500) || ![v[10],v[11],v[12]].every(minor) || v[10] + v[11] !== v[12]) return null;
 if (!Array.isArray(v[13]) || !v[13].length || v[13].length > 20 || v[13].some((r: unknown) => !Array.isArray(r) || r.length !== 11 || !positive(r[0]) || !relation(r[1]) || !positive(r[2]) || !text(r[3]) || !quantity(r[4]) || !minor(r[5]) || r[5] < 0 || !percent(r[6]) || !ids(r[7]) || !ids(r[8]) || !minor(r[9]) || !minor(r[10]))) return null;
 if (!Array.isArray(v[14]) || v[14].length < 2 || v[14].length > 100 || v[14].some((r: unknown) => !Array.isArray(r) || r.length !== 9 || !positive(r[0]) || !text(r[1],120) || !relation(r[2]) || !relation(r[3]) || r[4] !== "USD" || !minor(r[5]) || !minor(r[6]) || !relation(r[7]) || !relation(r[8]))) return null;
 if (new Set(v[13].map(r => r[0])).size !== v[13].length || new Set(v[14].map(r => r[0])).size !== v[14].length || v[14].reduce((n,r) => n + r[5],0) !== 0) return null;
 return v as Snapshot;
}
export function creditResponse(value: unknown, previous?: Credit | null): Credit | null {
 if (!object(value) || typeof value.creditOperationId !== "string" || !appId(value.creditOperationId,"credit") || typeof value.refundOperationId !== "string" || !appId(value.refundOperationId,"refund") || typeof value.orderId !== "string" || !appId(value.orderId,"order") || !positive(value.version) || !["request_retained","draft_claimed","review_approved","applied","accounting_verified"].includes(String(value.phase)) || !(value.phase === "accounting_verified" ? ["pending","requires_action","succeeded","failed","canceled"].includes(String(value.providerStatus)) : value.providerStatus === "succeeded") || typeof value.pending !== "boolean" || value.mode !== "test" || value.requiresDraftReview !== (value.phase === "draft_claimed")) return null;
 if (previous && (value.creditOperationId !== previous.creditOperationId || value.refundOperationId !== previous.refundOperationId || value.orderId !== previous.orderId || Number(value.version) < previous.version || previous.phase === "accounting_verified" && value.phase !== "accounting_verified")) return null;
 if (value.phase === "accounting_verified") {
  const a = value.accounting;
  if (!object(a) || a.accountingVerified !== true || !positive(a.orderVersion) || !["refunded","partially_refunded"].includes(String(a.status)) || !positive(a.refundedMinor) || !minor(a.refundedMinor) || a.currency !== "USD" || typeof a.held !== "boolean" || a.mode !== "test" || (value.pending || value.providerStatus !== "succeeded") && !a.held) return null;
 } else if (value.accounting !== undefined) return null;
 if (value.phase === "request_retained" && value.draftReview !== undefined) return null;
 if (value.phase !== "request_retained" && (!object(value.draftReview) || !hash(value.draftReview.snapshotSha256) || !snapshotResponse(value.draftReview.snapshot))) return null;
 if (value.retryAvailable !== undefined && typeof value.retryAvailable !== "boolean" || value.retryAvailable === true && (!value.pending || value.phase === "accounting_verified")) return null;
 return value as Credit;
}
export function previewResponse(value: unknown): Preview | null {
 if (!object(value) || typeof value.refundOperationId !== "string" || !appId(value.refundOperationId,"refund") || !positive(value.refundVersion) || !object(value.preview)) return null;
 const p = value.preview;
 if (!hash(p.sourceFingerprint) || p.currency !== "USD" || !positive(p.refundAmountMinor) || !minor(p.refundAmountMinor) || !object(p.invoice) || !text(p.invoice.number,120) || !validDate(p.invoice.date) || !minor(p.invoice.totalMinor) || Number(p.invoice.totalMinor) < Number(p.refundAmountMinor) || p.requiresAllocationReview !== true || p.requiresDraftReview !== true || !Array.isArray(p.lines) || !p.lines.length || p.lines.length > 20) return null;
 for (const r of p.lines) if (!object(r) || typeof r.lineKey !== "string" || !/^credit_line_[a-f0-9]{64}$/.test(r.lineKey) || !text(r.description) || !quantity(r.quantity) || !percent(r.discountPercent) || ![r.unitPriceMinor,r.subtotalMinor,r.taxMinor,r.totalMinor].every(minor) || Number(r.unitPriceMinor)<0 || Number(r.subtotalMinor)<0 || Number(r.totalMinor)<0) return null;
 if (new Set(p.lines.map(r=>r.lineKey)).size !== p.lines.length) return null;
 return value as Preview;
}
// App journal IDs are deterministic, allowing read-only recovery after a lost
// begin response without replaying a mutation or exposing native IDs.
export async function recoveryId(kind: "refund" | "credit", identity: string, requestId?: string) {
 const value = kind === "refund" ? ["tngo-merchandise-refund-v1","org_tngo",identity,requestId] : ["tngo-merchandise-credit-v1","org_tngo",identity];
 const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)));
 return "merch_" + kind + "_" + Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}

export type RecoveryGrant = { type: "refund" | "credit"; id: string; version: number };
/** Only a validated saved GET can authorize an explicit interrupted-step recovery. */
export function recoveryGrantFor(type: "refund" | "credit", action: string, operation: Refund | Credit | null): RecoveryGrant | null {
 if (action !== "get" || !operation?.pending || operation.retryAvailable !== true) return null;
 if (type === "refund" && "operationId" in operation && ["reviewed","native_claimed","provider_observed"].includes(operation.phase)) return {type,id:operation.operationId,version:operation.version};
 if (type === "credit" && "creditOperationId" in operation && ["request_retained","review_approved"].includes(operation.phase)) return {type,id:operation.creditOperationId,version:operation.version};
 return null;
}
export function matchesRecoveryGrant(grant: RecoveryGrant | null, type: "refund" | "credit", operation: Refund | Credit | null, id: unknown, version: unknown): boolean {
 const current = recoveryGrantFor(type,"get",operation);
 return Boolean(grant && current && grant.type === type && grant.id === current.id && grant.version === current.version && id === grant.id && version === grant.version);
}
