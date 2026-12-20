/** Customer authentication only. Executive sign-in is never a customer issuer. */
export const TRIGGER_REDIRECT_URI = "tv.tngo.app://auth/callback";
export const DEFAULT_TRIGGER_ISSUER = "https://customer-auth.tervory.com";
/** ZITADEL's numeric application@project ID is an opaque public application identifier. */
export function projectClientId(value: string) {
  return /^[0-9]{16,30}@[A-Za-z0-9_-]{1,100}$/.test(value);
}
export type TriggerConfig = { issuer: string; clientId: string };
export function triggerConfig(input: {
  issuer?: string;
  clientId?: string;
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
      (!/^[A-Za-z0-9._~-]{3,200}$/.test(clientId) && !projectClientId(clientId))
    )
      return null;
    return { issuer, clientId };
  } catch {
    return null;
  }
}
