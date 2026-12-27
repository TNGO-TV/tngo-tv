"use client";
import "./account.css";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { safeAccountReturnTo } from "../../lib/auth/customer";
type Session = { signedIn: boolean; userId: string | null; expiresAt: number | null };
const empty: Session = { signedIn: false, userId: null, expiresAt: null };
const Context = createContext({ isLoaded: false, ...empty });
export function TriggerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState({ isLoaded: false, ...empty });
  useEffect(() => {
    let controller: AbortController | null = null;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      controller?.abort();
      clearTimeout(expiryTimer);
      controller = new AbortController();
      const active = controller;
      fetch("/api/auth/session", {
        cache: "no-store",
        credentials: "same-origin",
        signal: active.signal,
      })
        .then(async (response) => {
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error("Session unavailable");
          }
          return (await response.json()) as Session;
        })
        .then((value) => {
          if (active.signal.aborted) return;
          const valid =
            value.signedIn &&
            /^trigger:[A-Za-z0-9._:@-]+$/.test(value.userId ?? "") &&
            typeof value.expiresAt === "number" &&
            value.expiresAt > Date.now();
          setSession({ isLoaded: true, ...(valid ? value : empty) });
          if (valid)
            expiryTimer = setTimeout(
              refresh,
              // A longer timer overflows and fires at once.
              Math.min(60 * 60_000, Math.max(1, value.expiresAt! - Date.now())),
            );
        })
        .catch(() => {
          if (!active.signal.aborted) setSession({ isLoaded: true, ...empty });
        });
    };
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      controller?.abort();
      clearTimeout(expiryTimer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return <Context.Provider value={session}>{children}</Context.Provider>;
}
export function useAuth() {
  const session = useContext(Context);
  return {
    isLoaded: session.isLoaded,
    isSignedIn: session.signedIn,
    userId: session.userId,
    sessionId: session.expiresAt ? String(session.expiresAt) : null,
  };
}
export function useUser() {
  const auth = useAuth();
  // No provider profile claims or contact PII are hydrated into the browser.
  const user = {
    id: auth.userId ?? "",
    firstName: null as string | null,
    fullName: null as string | null,
    username: null as string | null,
    primaryEmailAddress: null as { emailAddress: string; verification: { status: string } } | null,
  };
  return { ...auth, user };
}
export async function signOut({ redirectUrl = "/sign-in" }: { redirectUrl?: string } = {}) {
  const response = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error("Sign out could not be completed. Retry to revoke your session.");
  window.location.assign(
    redirectUrl.startsWith("/sign-in") ? redirectUrl : safeAccountReturnTo(redirectUrl),
  );
}
export function useTrigger() {
  const { user, isSignedIn, sessionId } = useUser();
  return {
    signOut,
    openUserProfile: () => {
      if (typeof window === "undefined") return false;
      if (window.location.pathname === "/account/settings") return false;
      window.location.assign("/account/settings");
      return true;
    },
    user: isSignedIn ? user : null,
    session: sessionId ? { id: sessionId } : null,
  };
}
export async function startTriggerSignIn(returnTo: string) {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "sign-in", returnTo: safeAccountReturnTo(returnTo) }),
  });
  const result = (await response.json()) as { url?: string };
  if (!response.ok || !result.url || new URL(result.url).protocol !== "https:")
    throw new Error("Sign-in is unavailable. Please retry.");
  window.location.assign(result.url);
}
export function SignIn({ forceRedirectUrl }: { forceRedirectUrl: string; [key: string]: unknown }) {
  // Shown only after the session has loaded in the browser, so the address is there to read.
  const [error, setError] = useState(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("retry") === "1"
      ? "We couldn't finish signing you in. Please try again."
      : "",
  );
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <button
        className="accountPrimary"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await startTriggerSignIn(forceRedirectUrl);
          } catch {
            setError("Sign-in is unavailable. Please retry.");
            setBusy(false);
          }
        }}
      >
        Continue to sign in
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function SignUp({ forceRedirectUrl }: { forceRedirectUrl: string; [key: string]: unknown }) {
  return (
    <a
      className="accountPrimary"
      href={`/sign-up?return_to=${encodeURIComponent(safeAccountReturnTo(forceRedirectUrl))}`}
    >
      Create your TNGO account
    </a>
  );
}
