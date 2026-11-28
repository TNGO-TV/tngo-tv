// Prepared Studio adapter. Shared persistence and publication registry remain Central-owned.
import type { PolicyIdentity, PolicyPresentationEnvelope } from "./policy-acceptance";
export type CreatorDocument = PolicyIdentity<"creators" | "terms" | "community"> & {
  title: string;
  action: "assent";
};
export type CreatorPresentation = PolicyPresentationEnvelope & {
  entityType: "channel";
  entityId: string;
  documents: CreatorDocument[];
};
export type RepresentedParty = { kind: "individual" | "organization"; legalName: string };
export type CreatorAssentRequest = {
  presentationId: string;
  idempotencyKey: string;
  entityType: "channel";
  entityId: string;
  templateVersion: string;
  representedParty: RepresentedParty;
  capacityConfirmed: true;
  authorityConfirmed: true;
  items: Array<Omit<CreatorDocument, "title"> & { confirmed: true }>;
};
const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value && typeof value === "object" && !Array.isArray(value));
const text = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
export function validCreatorPresentation(value: unknown): value is CreatorPresentation {
  if (
    !record(value) ||
    value.published !== true ||
    !text(value.presentationId) ||
    !text(value.accountUserId) ||
    value.entityType !== "channel" ||
    !text(value.entityId) ||
    !text(value.templateVersion) ||
    !Array.isArray(value.documents) ||
    value.documents.length !== 3
  )
    return false;
  const keys = new Set<string>();
  for (const doc of value.documents) {
    if (
      !record(doc) ||
      !["creators", "terms", "community"].includes(String(doc.documentKey)) ||
      !text(doc.version) ||
      !text(doc.title) ||
      typeof doc.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(doc.sha256) ||
      doc.action !== "assent"
    )
      return false;
    keys.add(String(doc.documentKey));
  }
  return keys.size === 3;
}
export function creatorReceiptMatches(
  value: unknown,
  presentation: CreatorPresentation,
  party: RepresentedParty,
): boolean {
  if (
    !record(value) ||
    value.presentationId !== presentation.presentationId ||
    value.accountUserId !== presentation.accountUserId ||
    value.entityType !== presentation.entityType ||
    value.entityId !== presentation.entityId ||
    value.templateVersion !== presentation.templateVersion ||
    !record(value.representedParty) ||
    value.representedParty.kind !== party.kind ||
    value.representedParty.legalName !== party.legalName ||
    !Array.isArray(value.receipts) ||
    value.receipts.length !== presentation.documents.length
  )
    return false;
  const ids = new Set<string>();
  for (const doc of presentation.documents) {
    const matches = value.receipts.filter(
      (row) =>
        record(row) &&
        row.documentKey === doc.documentKey &&
        row.version === doc.version &&
        row.sha256 === doc.sha256 &&
        row.action === "assent",
    );
    if (
      matches.length !== 1 ||
      !record(matches[0]) ||
      !text(matches[0].id) ||
      typeof matches[0].recordedAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(matches[0].recordedAt) ||
      !Number.isFinite(Date.parse(matches[0].recordedAt))
    )
      return false;
    ids.add(matches[0].id);
  }
  return ids.size === presentation.documents.length;
}
