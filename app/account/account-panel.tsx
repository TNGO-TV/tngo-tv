"use client";

import { ClerkProvider, SignIn, SignUp, useClerk, useUser } from "@clerk/react";
import { safeAccountReturnTo } from "../../lib/auth/customer";

type AccountPanelProps = {
  publishableKey: string;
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

export function CustomerSession({ publishableKey, children }: { publishableKey: string; children: React.ReactNode }) {
  return <ClerkProvider publishableKey={publishableKey} signInUrl="/sign-in" signUpUrl="/sign-up" afterSignOutUrl="/sign-in">{children}</ClerkProvider>;
}

export function AccountPanel({ publishableKey, mode, returnTo }: AccountPanelProps) {
  const destination = safeAccountReturnTo(returnTo);
  const query = `?return_to=${encodeURIComponent(destination)}`;
  return <ClerkProvider
    publishableKey={publishableKey}
    signInUrl={`/sign-in${query}`}
    signUpUrl={`/sign-up${query}`}
    signInForceRedirectUrl={destination}
    signUpForceRedirectUrl={destination}
    afterSignOutUrl="/sign-in"
    appearance={{ variables: { colorPrimary: "#b6212b", borderRadius: "0.5rem", fontFamily: "Arial, sans-serif" } }}
  >
    {mode === "sign-in" ? <SignIn routing="hash" signUpUrl={`/sign-up${query}`} forceRedirectUrl={destination} signUpForceRedirectUrl={destination} />
      : mode === "sign-up" ? <SignUp routing="hash" signInUrl={`/sign-in${query}`} forceRedirectUrl={destination} signInForceRedirectUrl={destination} />
        : <SignedInAccount />}
    <ExistingAccount returnTo={destination} />
  </ClerkProvider>;
}
