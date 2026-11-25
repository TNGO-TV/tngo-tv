/** Central shared contract v1. Types confer no identity, acceptance or access.
 * Server persistence and current-requirement enforcement are a separate gate. */
export type PolicyAction = "assent" | "acknowledge";
export type PolicyIdentity<Key extends string = string> = {
  documentKey: Key; version: string; sha256: string; action: PolicyAction;
};
export type PolicyPresentationEnvelope = {
  presentationId: string; accountUserId: string; templateVersion: string; published: boolean;
};
export type PolicyReceipt<Key extends string = string> = PolicyIdentity<Key> & {
  id: string; recordedAt: string;
};
export type PolicyReceiptEnvelope = Pick<PolicyPresentationEnvelope, "presentationId" | "accountUserId" | "templateVersion">;
