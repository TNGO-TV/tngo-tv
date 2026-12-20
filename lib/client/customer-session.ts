/** HttpOnly Trigger cookies are never read by scripts. Public UI asks only for session status. */
let signedIn = false;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();
function refresh() {
  pending ??= fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then(async (response) =>
      response.ok ? ((await response.json()) as { signedIn?: boolean }) : null,
    )
    .then((value) => {
      signedIn = value?.signedIn === true;
      listeners.forEach((fn) => fn());
    })
    .catch(() => {
      signedIn = false;
      listeners.forEach((fn) => fn());
    })
    .finally(() => {
      pending = null;
    });
}
export function hasCustomerSession() {
  return signedIn;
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
