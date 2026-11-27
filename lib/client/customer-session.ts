/**
 * True when the browser holds a Clerk session cookie (Clerk's `__session` is readable by
 * scripts). Signed-out visitors skip account-only reads, so they never trigger a 401.
 */
export function hasCustomerSession() {
  try {
    return /(?:^|;\s*)__session(?:_[^=;]+)?=[^;]+/.test(document.cookie);
  } catch {
    return false;
  }
}

export function subscribeCustomerSession(update: () => void) {
  window.addEventListener("focus", update);
  window.addEventListener("pageshow", update);
  return () => { window.removeEventListener("focus", update); window.removeEventListener("pageshow", update); };
}
