/** Availability only: this module deliberately implements no cryptographic protocol.
 * Matrix Rust SDK (Apache-2.0) is a candidate, but this app has no native binding,
 * session store, identity verification, or tested group membership integration.
 * https://github.com/matrix-org/matrix-rust-sdk
 */
export const privateMessaging = Object.freeze({
  available: false as const,
  e2ee: false as const,
  reason:
    "Private messaging is unavailable while end-to-end encryption is being integrated and verified.",
});
export function requirePrivateMessaging(): never {
  throw new Error("PRIVATE_MESSAGING_UNAVAILABLE");
}
