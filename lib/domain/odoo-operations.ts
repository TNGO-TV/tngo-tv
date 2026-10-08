import { listStudioTemplates } from "./studio-templates/index.js";

export const ODOO_OPERATIONS_TOPIC = "tngo.odoo.operations.prepare.inactive";
export const ODOO_OPERATIONS_ACTION = "odoo.operations.prepare.inactive";
export type OperationSourceKind = "distribution_plan" | "editorial_draft" | "partner_message" | "newsletter_audience";
export type OperationTarget = "social.post" | "marketing.campaign" | "mailing.mailing";
export class OdooOperationsError extends Error {
  constructor(readonly code: string, readonly status = 409) { super(code); }
}

export function operationsWorkflows() {
  return listStudioTemplates().map(workflow => ({ ...workflow, version: 1 as const,
    preparationSupported: workflow.target === "operations-brief",
    href: workflow.target === "academy-course" ? "/course-studio" : null }));
}
export function operationTarget(kind: OperationSourceKind): OperationTarget {
  return kind === "newsletter_audience" ? "mailing.mailing" : kind === "partner_message" ? "marketing.campaign" : "social.post";
}
export function sourceWorkflows(kind: OperationSourceKind): string[] {
  return operationsWorkflows().filter(workflow => workflow.preparationSupported
    && (kind !== "newsletter_audience" || workflow.id === "brand-campaign")
    && (kind !== "partner_message" || workflow.audience === "brand")).map(workflow => workflow.id);
}
export type OdooOperationInput = {
  action: "prepare"; preparationScope: string; workflowId: string; workflowVersion: 1;
  sourceKind: OperationSourceKind; sourceId: string; sourceVersion: number; sourceSha256: string; target: OperationTarget;
};
export function parseOdooOperationInput(value: unknown): OdooOperationInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new OdooOperationsError("INVALID_OPERATION", 400);
  const data = value as Record<string, unknown>;
  const keys = ["action", "preparationScope", "workflowId", "workflowVersion", "sourceKind", "sourceId", "sourceVersion", "sourceSha256", "target"];
  if (Object.keys(data).length !== keys.length || Object.keys(data).some(key => !keys.includes(key))
    || data.action !== "prepare" || data.workflowVersion !== 1
    || !["distribution_plan", "editorial_draft", "partner_message", "newsletter_audience"].includes(String(data.sourceKind))
    || typeof data.sourceId !== "string" || !/^[a-zA-Z0-9_-]{1,200}$/.test(data.sourceId)
    || !Number.isSafeInteger(data.sourceVersion) || Number(data.sourceVersion) < 0
    || typeof data.sourceSha256 !== "string" || !/^[0-9a-f]{64}$/.test(data.sourceSha256)
    || typeof data.preparationScope !== "string" || !/^[0-9a-f]{64}$/.test(data.preparationScope)
    || !sourceWorkflows(data.sourceKind as OperationSourceKind).includes(String(data.workflowId))
    || data.target !== operationTarget(data.sourceKind as OperationSourceKind)) throw new OdooOperationsError("INVALID_OPERATION", 400);
  return data as OdooOperationInput;
}

export type CapabilityReadiness = { state: "unknown" | "fresh" | "stale" | "failed"; observedAt: string | null; modules: string[] };
/** Input is trusted server evidence only, never a request body or a historical setup action. */
export function capabilityReadiness(evidence?: unknown, now = Date.now()): CapabilityReadiness {
  const unknown: CapabilityReadiness = { state: "unknown", observedAt: null, modules: [] };
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) return unknown;
  const item = evidence as Record<string, unknown>;
  if (item.organizationId !== "org_tngo" || item.companyId !== 1 || item.siteId !== 1
    || typeof item.observedAt !== "string" || !Number.isFinite(Date.parse(item.observedAt))
    || Date.parse(item.observedAt) > now || !["verified", "failed"].includes(String(item.status))) return unknown;
  if (item.status === "failed") return { state: "failed", observedAt: item.observedAt, modules: [] };
  if (!Array.isArray(item.modules) || item.modules.some(module => typeof module !== "string" || !/^[a-z][a-z0-9_]{0,80}$/.test(module))) return unknown;
  if (now - Date.parse(item.observedAt) > 24 * 60 * 60 * 1000) return { state: "stale", observedAt: item.observedAt, modules: [] };
  return { state: "fresh", observedAt: item.observedAt, modules: [...new Set(item.modules as string[])].sort() };
}

export type OperationSource = { kind: OperationSourceKind; id: string; version: number; sha256: string; label: string;
  workflowIds: string[]; target: OperationTarget; accountReadiness: "ready" | "needs_configuration" | "not_applicable" };
export type OperationReceipt = { id: string; workflowId: string; workflowVersion: 1; sourceKind: OperationSourceKind;
  sourceId: string; sourceVersion: number; sourceSha256: string; target: OperationTarget;
  state: "inactive"; preparedAt: string; remoteConfirmation: "not_requested" };
