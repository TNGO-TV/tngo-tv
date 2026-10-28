export type BillingIdentity = { userId: string; sessionId: string };
/** Compare both subjects: a replacement session must not reuse an open editor. */
export function billingSessionMatches(editor: BillingIdentity | null, userId: string | undefined, sessionId: string | undefined) {
  return Boolean(editor && editor.userId === userId && editor.sessionId === sessionId);
}
