/** Metadata only: never pass API keys or credentials to this assessor. */
export function assessReleaseReadiness({
  production,
  hostedKeys = [],
  hostedTriggerMode = null,
  hostedInstanceMatches = false,
  productionOwnerBound = false,
  browserChecksPassed = false,
}) {
  const keys = new Set(hostedKeys);
  const checks = {
    productionInstance: Boolean(production?.productionInstanceId),
    productionDomain: production?.domain === "tngo.tv" && production?.complete === true,
    hostedTriggerConfiguration:
      keys.has("TRIGGER_CUSTOMER_ISSUER") &&
      keys.has("TRIGGER_CUSTOMER_CLIENT_ID") &&
      keys.has("TRIGGER_CUSTOMER_ORG_ID") &&
      keys.has("TRIGGER_OWNER_SUBJECTS") &&
      hostedTriggerMode === "live" &&
      hostedInstanceMatches,
    explicitOwnerBinding: productionOwnerBound,
    developmentBrowserAcceptance: browserChecksPassed,
  };
  return {
    readyForActivation: Object.values(checks).every(Boolean),
    checks,
    missing: Object.entries(checks)
      .filter(([, ok]) => !ok)
      .map(([name]) => name),
  };
}
