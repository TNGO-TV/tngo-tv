/** Metadata only: never pass API keys or credentials to this assessor. */
export function assessReleaseReadiness({
  production,
  hostedKeys = [],
  hostedClerkMode = null,
  hostedInstanceMatches = false,
  productionOwnerBound = false,
  browserChecksPassed = false,
}) {
  const keys = new Set(hostedKeys);
  const checks = {
    productionInstance: Boolean(production?.productionInstanceId),
    productionDomain: production?.domain === "tngo.tv" && production?.complete === true,
    hostedClerkKeys:
      keys.has("CLERK_PUBLISHABLE_KEY") &&
      keys.has("CLERK_SECRET_KEY") &&
      hostedClerkMode === "live" &&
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
