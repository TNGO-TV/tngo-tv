import type { CustomerNativeInvoiceHistory } from "../server/odoo-native-invoices";
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const minor = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
/** Validate the private invoice projection before React uses provider-backed fields. */
export function validCreatorInvoiceHistory(value: unknown): value is CustomerNativeInvoiceHistory {
 if (!object(value) || value.authority !== "odoo" || value.mode !== "test" || typeof value.hasMore !== "boolean"
  || !Array.isArray(value.records) || value.records.length > 50) return false;
 const ids = new Set<string>();
 for (const record of value.records) {
  if (!object(record) || typeof record.invoiceId !== "string" || !/^in_[A-Za-z0-9_]{1,180}$/.test(record.invoiceId)
   || ids.has(record.invoiceId)) return false;
  ids.add(record.invoiceId);
  if (record.status === "not_linked") { if (record.native !== null) return false; continue; }
  if (!["observed", "source_changed"].includes(String(record.status)) || !object(record.native)) return false;
  const native = record.native;
  if (!(native.number === null || typeof native.number === "string" && native.number.length <= 200)
   || !["draft", "posted", "cancel"].includes(String(native.state)) || typeof native.paymentState !== "string"
   || !["not_paid", "in_payment", "paid", "partial", "reversed", "blocked", "invoicing_legacy"].includes(native.paymentState)
   || !minor(native.totalMinor) || !minor(native.residualMinor) || !minor(native.refundedMinor)
   || native.residualMinor > native.totalMinor || native.refundedMinor > native.totalMinor || native.currency !== "USD"
   || !["matched", "pending", "held"].includes(String(native.reconciliation))
   || record.status === "source_changed" && native.reconciliation !== "pending"
   || typeof native.observedAt !== "string" || native.observedAt.length > 32) return false;
  const stamp = Date.parse(native.observedAt);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString() !== native.observedAt) return false;
 }
 return true;
}
