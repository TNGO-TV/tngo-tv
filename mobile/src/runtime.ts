import { triggerConfig } from "./trigger-config.ts";
/** tngo.tv is the only TNGO site (owner, 27 Oct). */
export const SITE = "https://tngo.tv";
export function triggerConfiguration() {
  return triggerConfig({
    issuer: process.env.EXPO_PUBLIC_TRIGGER_ISSUER,
    clientId: process.env.EXPO_PUBLIC_TRIGGER_CLIENT_ID,
    orgId: process.env.EXPO_PUBLIC_TRIGGER_ORG_ID,
    nativeReady: process.env.EXPO_PUBLIC_TRIGGER_NATIVE_READY,
  });
}
/** Enable only after the server confirms identity-provider deletion, not just vault purge. */
export function triggerDeletionReady() {
  return (
    !!triggerConfiguration() && process.env.EXPO_PUBLIC_TRIGGER_ACCOUNT_DELETE_READY === "true"
  );
}
