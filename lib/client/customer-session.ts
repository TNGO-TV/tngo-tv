/** HttpOnly Trigger cookies are never read by scripts. Public UI asks only for session status. */
let accountId: string | null = null;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
function refresh() {
  pending ??= fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then(async (response) =>
      response.ok
        ? ((await response.json()) as { signedIn?: boolean; userId?: string; expiresAt?: number })
        : null,
    )
    .then((value) => {
      accountId =
        value?.signedIn === true &&
        /^trigger:[A-Za-z0-9._:-]{1,180}$/.test(value.userId ?? "") &&
        typeof value.expiresAt === "number" &&
        value.expiresAt > Date.now()
          ? value.userId!
          : null;
      listeners.forEach((fn) => fn());
    })
    .catch(() => {
      accountId = null;
      listeners.forEach((fn) => fn());
    })
    .finally(() => {
      pending = null;
    });
}
export function hasCustomerSession() {
  return accountId !== null;
}
/** Opaque identity only, so observers also reset when the signed-in account changes. */
export function customerSessionAccountId() {
  return accountId;
}
export function subscribeCustomerSession(update: () => void) {
  listeners.add(update);
  if (listeners.size === 1) {
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    refresh();
  }
  return () => {
    listeners.delete(update);
    if (!listeners.size) {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    }
  };
}
