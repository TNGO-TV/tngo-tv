"use client";

import { ClerkProvider, useClerk, useUser } from "@clerk/nextjs";
// Next's routing wrappers use CommonJS require() in ESM. The official React
// controls support our hash routes without that Vinext-incompatible wrapper.
import { SignIn, SignUp } from "@clerk/react";
import { createContext, useContext } from "react";
import { safeAccountReturnTo } from "../../lib/auth/customer";

type AccountPanelProps = {
  mode: "sign-in" | "sign-up" | "account";
  returnTo: string;
};

function SignedInAccount() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  if (!isLoaded) return <p role="status">Loading your account…</p>;
  if (!isSignedIn) return <div className="accountChoices"><a className="accountPrimary" href="/sign-in">Sign in</a><a className="accountSecondary" href="/sign-up">Create an account</a></div>;
  const primary = user.primaryEmailAddress;
  return <div className="accountDetails">
    <h2>{user.fullName || "Your TNGO account"}</h2>
    <p>{primary?.emailAddress}</p>
    {primary?.verification.status !== "verified" && <p role="status">Verify your primary email address to access your course library.</p>}
    <div className="accountChoices"><a className="accountPrimary" href="/academy/library">My course library</a><button className="accountSecondary" onClick={() => void signOut({ redirectUrl: "/sign-in" })}>Sign out</button></div>
  </div>;
}

function ExistingAccount({ returnTo }: { returnTo: string }) {
  const { signOut } = useClerk();
  const { isSignedIn } = useUser();
  const href = `/signin-with-chatgpt?return_to=${encodeURIComponent(returnTo === "/account" ? "/academy/library" : returnTo)}`;
  return <div className="accountExisting"><p>Previously used ChatGPT to join TNGO?</p><a href={href} onClick={(event) => {
    if (isSignedIn) { event.preventDefault(); void signOut({ redirectUrl: href }); }
  }}>Continue with your existing account →</a><small>New accounts have a separate course library. Purchases are not transferred automatically.</small></div>;
}

const CustomerSessionEnabled = createContext(false);

export function CustomerSession({ publishableKey, children }: { publishableKey: string; children: React.ReactNode }) {
  return <CustomerSessionEnabled.Provider value={Boolean(publishableKey)}>{publishableKey ? <ClerkProvider publishableKey={publishableKey} signInUrl="/sign-in" signUpUrl="/sign-up" afterSignOutUrl="/sign-in" appearance={{ variables: { colorPrimary: "#b6212b", borderRadius: "0.5rem", fontFamily: "Arial, sans-serif" } }}>{children}</ClerkProvider> : children}</CustomerSessionEnabled.Provider>;
}

function SignedAccountNavigation() {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded) return <a href="/account">My account</a>;
  if (!isSignedIn) return <><a href="/sign-in">Sign in</a><a className="join" href="/sign-up">Join TNGO</a></>;
  return <a href="/account" aria-label="Your TNGO account"><span aria-hidden="true">● </span>{user.firstName || "My account"}</a>;
}

export function AccountNavigation() {
  const enabled = useContext(CustomerSessionEnabled);
  return enabled ? <SignedAccountNavigation /> : <><a href="/account">My account</a><a className="join" href="/sign-up">Join TNGO</a></>;
}

export function AccountPanel({ mode, returnTo }: AccountPanelProps) {
  const destination = safeAccountReturnTo(returnTo);
  const query = `?return_to=${encodeURIComponent(destination)}`;
  return <>
    {mode === "sign-in" ? <SignIn routing="hash" signUpUrl={`/sign-up${query}`} forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />
      : mode === "sign-up" ? <SignUp routing="hash" signInUrl={`/sign-in${query}`} forceRedirectUrl={destination} signInForceRedirectUrl={destination} />
        : <SignedInAccount />}
    <ExistingAccount returnTo={destination} />
  </>;
}
