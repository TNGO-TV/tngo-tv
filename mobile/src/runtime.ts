/** tngo.tv is the only TNGO site (owner, 27 Oct). */
export const SITE = "https://tngo.tv";

/** The Clerk publishable key for tngo.tv. */
export function clerkPublishableKey() {
  const key = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() ?? "";
  return /^pk_(?:live|test)_/.test(key) ? key : "";
}
