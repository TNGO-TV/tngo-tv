"use client";

// Vinext's browser runtime cannot load Next SDK server-action dependencies.
// Keep browser components on Clerk's framework-independent React SDK.
import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from "@clerk/react";
import { createContext, useContext, useEffect, useState } from "react";
import { safeAccountReturnTo } from "../../lib/auth/customer";

type AccountPanelProps = {
  mode: "sign-in" | "sign-up" | "account";
  returnTo: string;
};

function SignedInAccount() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const [access, setAccess] = useState<{ userId: string; accountType: string; workspaces: Array<{ label: string; href: string }> } | null>(null);
  const [accessUnavailable, setAccessUnavailable] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const controller = new AbortController();
    fetch("/api/account/access", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("access unavailable");
        return response.json() as Promise<{ accountType: string; workspaces: Array<{ label: string; href: string }> }>;
      })
      .then((result) => {
        if (!result || typeof result.accountType !== "string" || !Array.isArray(result.workspaces)
          || result.workspaces.some(workspace => !workspace || typeof workspace.label !== "string"
            || typeof workspace.href !== "string" || !["/studio", "/channel-studio", "/course-studio"].includes(workspace.href))) throw new Error("access unavailable");
        if (!controller.signal.aborted) {
          setAccess({ ...result, userId: user.id });
          setAccessUnavailable(null);
        }
      })
      .catch(() => { if (!controller.signal.aborted) setAccessUnavailable(user.id); });
    return () => controller.abort();
  }, [isLoaded, isSignedIn, user?.id]);
  if (!isLoaded) return <p role="status">Loading your account…</p>;
  if (!isSignedIn) return <div className="accountChoices"><a className="accountPrimary" href="/sign-in">Sign in</a><a className="accountSecondary" href="/sign-up">Create an account</a></div>;
  const primary = user.primaryEmailAddress;
  const currentAccess = access?.userId === user.id ? access : null;
  return <div className="accountDetails">
    <h2>{user.fullName || "Your TNGo account"}</h2>
    <p>{primary?.emailAddress}</p>
    <p role="status">{currentAccess?.accountType ?? (accessUnavailable === user.id ? "Account permissions are temporarily unavailable." : "Checking your account permissions…")}</p>
    {currentAccess?.workspaces.length ? <div className="accountChoices">{currentAccess.workspaces.map((workspace) => <a key={workspace.href} className="accountSecondary" href={workspace.href}>{workspace.label}</a>)}</div> : null}
    {primary?.verification.status !== "verified" && <p role="status">Verify your primary email address to access your course library.</p>}
    {signOutError && <p role="alert">{signOutError}</p>}
    <div className="accountChoices"><a className="accountPrimary" href="/academy/library">My course library</a><button className="accountSecondary" disabled={signingOut} onClick={async () => {
      setSigningOut(true); setSignOutError("");
      try { await signOut({ redirectUrl: "/sign-in" }); }
      catch { setSignOutError("Sign out could not be completed. Your account is still open; try again."); }
      finally { setSigningOut(false); }
    }}>{signingOut ? "Signing out…" : "Sign out"}</button></div>
  </div>;
}

const CustomerSessionEnabled = createContext(false);

export function CustomerSession({ publishableKey, children }: { publishableKey: string; children: React.ReactNode }) {
  return <CustomerSessionEnabled.Provider value={Boolean(publishableKey)}>{publishableKey ? <ClerkProvider publishableKey={publishableKey} signInUrl="/sign-in" signUpUrl="/sign-up" afterSignOutUrl="/sign-in" appearance={{ variables: { colorPrimary: "#b6212b", borderRadius: "0.5rem", fontFamily: "Arial, sans-serif" } }}>{children}</ClerkProvider> : children}</CustomerSessionEnabled.Provider>;
}

function SignedAccountNavigation() {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded) return <a href="/account">My account</a>;
  if (!isSignedIn) return <><a href="/sign-in">Sign in</a><a className="join" href="/sign-up">Join TNGo</a></>;
  return <a href="/account" aria-label="Your TNGo account"><span aria-hidden="true">● </span>{user.firstName || "My account"}</a>;
}

function ClerkSwitchAccount({ className, returnTo }: { className: string; returnTo: string }) {
  const { signOut } = useClerk();
  const [error, setError] = useState("");
  const href = `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`;
  return <><a className={className} href={href} onClick={async (event) => {
    event.preventDefault(); setError("");
    try { await signOut({ redirectUrl: href }); }
    catch { setError("Could not switch accounts. Try again."); }
  }}>Switch account <b>→</b></a>{error && <p role="alert">{error}</p>}</>;
}

export function SwitchAccountLink({ className, returnTo }: { className: string; returnTo: string }) {
  const enabled = useContext(CustomerSessionEnabled);
  return enabled ? <ClerkSwitchAccount className={className} returnTo={returnTo} /> : <a className={className} href={`/signout-with-chatgpt?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`}>Switch account <b>→</b></a>;
}

export function AccountNavigation() {
  const enabled = useContext(CustomerSessionEnabled);
  return enabled ? <SignedAccountNavigation /> : <><a href="/account">My account</a><a className="join" href="/sign-up">Join TNGo</a></>;
}

export function AccountPanel({ mode, returnTo }: AccountPanelProps) {
  const destination = safeAccountReturnTo(returnTo);
  const query = `?return_to=${encodeURIComponent(destination)}`;
  return <>
    {mode === "sign-in" ? <SignIn routing="hash" signUpUrl={`/sign-up${query}`} forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />
      : mode === "sign-up" ? <SignUp routing="hash" signInUrl={`/sign-in${query}`} forceRedirectUrl={destination} signInForceRedirectUrl={destination} />
        : <SignedInAccount />}
  </>;
}
