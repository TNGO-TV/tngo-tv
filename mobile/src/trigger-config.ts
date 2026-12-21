/** Customer authentication only. Executive sign-in is never a customer issuer. */
export const TRIGGER_REDIRECT_URI = "tv.tngo.app://auth/callback";
export const DEFAULT_TRIGGER_ISSUER = "https://customer-auth.tervory.com";
/** ZITADEL's numeric application@project ID is an opaque public application identifier. */
export function projectClientId(value: string) {
  return /^[0-9]{16,30}@[A-Za-z0-9_-]{1,100}$/.test(value);
}
export type TriggerConfig = { issuer: string; clientId: string; orgId?: string };
/**
 * ZITADEL names the account's organization in its tokens only when this is requested, and tngo.tv
 * refuses a token without it. Naming TNGO's organization also creates new accounts inside it.
 */
export function triggerScopes(config: TriggerConfig) {
  return [
    "openid",
    "offline_access",
    "urn:zitadel:iam:user:resourceowner",
    ...(config.orgId ? [`urn:zitadel:iam:org:id:${config.orgId}`] : []),
  ];
}
export function triggerConfig(input: {
  issuer?: string;
  clientId?: string;
  orgId?: string;
  nativeReady?: string;
}): TriggerConfig | null {
  if (input.nativeReady !== "true") return null;
  const issuer = input.issuer || DEFAULT_TRIGGER_ISSUER;
  const clientId = input.clientId ?? "";
  try {
    const url = new URL(issuer);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.href.replace(/\/$/, "") !== issuer ||
      /(^|[.-])(executive|exec)([.-]|$)/i.test(url.hostname) ||
      (!/^[A-Za-z0-9._~-]{3,200}$/.test(clientId) && !projectClientId(clientId)) ||
      (input.orgId && !/^[0-9]{16,40}$/.test(input.orgId))
    )
      return null;
    return { issuer, clientId, ...(input.orgId ? { orgId: input.orgId } : {}) };
  } catch {
    return null;
  }
}
