"use client";

// Vinext's browser runtime cannot load Next SDK server-action dependencies.
// Keep browser components on Clerk's framework-independent React SDK.
import { usePathname } from "next/navigation";
import { publicBrowsingPage } from "../../lib/domain/public-browsing";
import { ClerkProvider, SignIn, SignUp, useAuth, useClerk, useUser } from "@clerk/react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { hasCustomerSession, subscribeCustomerSession } from "../../lib/client/customer-session";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import { captureProductEvent } from "../../lib/client/product-analytics";
import { NewsletterPreferences } from "./newsletter-preferences";

type AccountPanelProps = {
  mode: "sign-in" | "sign-up" | "account";
  returnTo: string;
};

type AccountAccess = { accountType: string; workspaces: Array<{ label: string; href: string }> };
type AccessResult = { userId: string; attempt: number } & (
  { status: "ready"; access: AccountAccess } | { status: "error" }
);

function SignedInAccount({ returnTo }: { returnTo: string }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { sessionId } = useAuth();
  const { signOut, openUserProfile } = useClerk();
  const [accessResult, setAccessResult] = useState<AccessResult | null>(null);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const [profileError, setProfileError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    const controller = new AbortController();
    const request = { userId: user.id, attempt: accessAttempt };
    // Stalled requests offer a retry; cleanup never updates another user's state.
    const timeout = setTimeout(() => {
      controller.abort();
      setAccessResult({ ...request, status: "error" });
    }, 15000);
    fetch("/api/account/access", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("access unavailable");
        return response.json() as Promise<AccountAccess>;
      })
      .then((result) => {
        if (
          !result ||
          typeof result.accountType !== "string" ||
          !result.accountType.trim() ||
          !Array.isArray(result.workspaces) ||
          result.workspaces.some(
            (workspace) =>
              !workspace ||
              typeof workspace.label !== "string" ||
              typeof workspace.href !== "string" ||
              !["/studio", "/channel-studio", "/course-studio"].includes(workspace.href),
          )
        )
          throw new Error("access unavailable");
        if (!controller.signal.aborted) {
          setAccessResult({ ...request, status: "ready", access: result });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccessResult({ ...request, status: "error" });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [isLoaded, isSignedIn, user?.id, accessAttempt]);
  if (!isLoaded)
    return (
      <p className="accountLoading" role="status">
        Loading your account…
      </p>
    );
  if (!isSignedIn)
    return (
      <SignIn
        routing="hash"
        signUpUrl={`/sign-up?return_to=${encodeURIComponent(returnTo)}`}
        forceRedirectUrl={returnTo}
        signUpForceRedirectUrl={returnTo}
      />
    );
  const primary = user.primaryEmailAddress;
  const currentResult =
    accessResult?.userId === user.id && accessResult.attempt === accessAttempt
      ? accessResult
      : null;
  const currentAccess = currentResult?.status === "ready" ? currentResult.access : null;
  const canPairTv =
    currentAccess?.workspaces.some((workspace) => workspace.href === "/studio") === true;
  const manageProfile = () => {
    setProfileError("");
    try {
      openUserProfile();
    } catch {
      setProfileError("Account settings could not open. Try again.");
    }
  };
  return (
    <div className="accountDetails">
      <header className="accountIdentity ph-mask">
        <span className="accountAvatar ph-mask" aria-hidden="true">
          {(user.firstName || user.fullName || "T").slice(0, 1)}
        </span>
        <div>
          <p className="accountEyebrow">Your account</p>
          <h2 className="ph-mask">{user.fullName || "TNGO member"}</h2>
          <p className="ph-mask">{primary?.emailAddress}</p>
        </div>
      </header>
      <div className="accountDestinations">
        <a href="/academy/library">
          <span className="accountEyebrow">Academy</span>
          <strong>
            My learning <span aria-hidden="true">↗</span>
          </strong>
          <span>Continue your courses, lessons and private notes.</span>
        </a>
        <a href="/account/community">
          <span className="accountEyebrow">Community</span>
          <strong>
            Your profile <span aria-hidden="true">↗</span>
          </strong>
          <span>Manage your display name and interests.</span>
        </a>
        {canPairTv ? (
          <a href="/activate">
            <span className="accountEyebrow">Account &amp; devices</span>
            <strong>
              Pair a TV <span aria-hidden="true">↗</span>
            </strong>
            <span>Enter the code shown on your TV to link it.</span>
          </a>
        ) : (
          <article>
            <span className="accountEyebrow">Account &amp; devices</span>
            <strong>TV pairing</strong>
            <span>
              {!currentResult
                ? "Checking TV pairing access…"
                : currentResult.status === "error"
                  ? "TV pairing access could not be checked. Retry permissions below."
                  : "TV pairing is currently available to the platform owner."}
            </span>
          </article>
        )}
      </div>
      <section
        className="accountAccess"
        aria-labelledby="account-access-heading"
        aria-busy={!currentResult}
      >
        <h3 id="account-access-heading">Workspace access</h3>
        <p role="status">
          {currentAccess?.accountType ??
            (currentResult?.status === "error"
              ? "Account permissions are temporarily unavailable."
              : "Checking your account permissions…")}
        </p>
        {currentResult?.status === "error" && (
          <button
            type="button"
            className="accountSecondary"
            onClick={() => setAccessAttempt((attempt) => attempt + 1)}
          >
            Retry permissions
          </button>
        )}
        {currentAccess?.workspaces.length ? (
          <div className="accountChoices">
            {currentAccess.workspaces.map((workspace) => (
              <a key={workspace.href} className="accountSecondary" href={workspace.href}>
                {workspace.label} <span aria-hidden="true">→</span>
              </a>
            ))}
          </div>
        ) : null}
      </section>
      <section className="accountSecurity" aria-labelledby="account-security-heading">
        <div>
          <h3 id="account-security-heading">Profile &amp; security</h3>
          <p>Manage your email, password and sign-in security.</p>
        </div>
        <button type="button" className="accountSecondary" onClick={manageProfile}>
          Account settings
        </button>
      </section>
      {primary?.verification.status !== "verified" && (
        <div className="accountNotice">
          <p role="status">Verify your primary email address to access your course library.</p>
          <button type="button" className="accountSecondary" onClick={manageProfile}>
            Verify email
          </button>
        </div>
      )}
      {primary?.verification.status === "verified" && sessionId && (
        <NewsletterPreferences
          accountId={user.id}
          email={primary.emailAddress}
          sessionId={sessionId}
        />
      )}
      {profileError && <p role="alert">{profileError}</p>}
      {signOutError && <p role="alert">{signOutError}</p>}
      <div className="accountChoices accountSignOut">
        <p>Your notes and course progress are private to your account.</p>
        <button
          type="button"
          className="accountSecondary"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            setSignOutError("");
            try {
              await signOut({ redirectUrl: "/sign-in" });
            } catch {
              setSignOutError(
                "Sign out could not be completed. Your account is still open; try again.",
              );
            } finally {
              setSigningOut(false);
            }
          }}
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </div>
  );
}

const CustomerSessionEnabled = createContext(false);
const PublicAccountNavigationEnabled = createContext(false);

export function useCustomerSessionEnabled() {
  return useContext(CustomerSessionEnabled);
}

export function useAccountNavigationEnabled() {
  const privateSession = useContext(CustomerSessionEnabled);
  const publicNavigation = useContext(PublicAccountNavigationEnabled);
  return publicNavigation || privateSession;
}

export function CustomerSession({
  publishableKey,
  children,
}: {
  publishableKey: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (publicBrowsingPage(pathname ?? ""))
    return (
      <PublicAccountNavigationEnabled.Provider value={Boolean(publishableKey)}>
        {children}
      </PublicAccountNavigationEnabled.Provider>
    );
  return (
    <CustomerSessionEnabled.Provider value={Boolean(publishableKey)}>
      {publishableKey ? (
        <ClerkProvider
          publishableKey={publishableKey}
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          afterSignOutUrl="/sign-in"
          appearance={{
            variables: {
              colorPrimary: "#C8E600",
              colorPrimaryForeground: "#0B0C0E",
              colorBackground: "#141619",
              colorInput: "#0E1013",
              colorInputForeground: "#FFFFFF",
              colorForeground: "#FFFFFF",
              colorMutedForeground: "#9CA3AF",
              colorNeutral: "#FFFFFF",
              borderRadius: "0rem",
              fontFamily: '"Plus Jakarta Sans", Arial, sans-serif',
            },
          }}
        >
          {children}
        </ClerkProvider>
      ) : (
        children
      )}
    </CustomerSessionEnabled.Provider>
  );
}

function SignedAccountNavigation() {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded) return <a href="/account">My account</a>;
  if (!isSignedIn)
    return (
      <>
        <a href="/sign-in">Sign in</a>
        <a className="join" href="/sign-up">
          Join TNGO
        </a>
      </>
    );
  return (
    <a className="accountVisibleName ph-mask" href="/account" aria-label="Your TNGO account">
      <span aria-hidden="true">● </span>
      {user.firstName || "My account"}
    </a>
  );
}

const HEADER_NAME_KEY = "tngo:header-name";
const ACCOUNT_LINKS = [
  { label: "My account", href: "/account" },
  { label: "Billing & membership", href: "/account/billing" },
  { label: "Verification", href: "/account/community" },
  { label: "Social profile", href: "/social/profile" },
] as const;

const WORKSPACES_KEY = "tngo:header-workspaces";
const WORKSPACE_HREFS = ["/studio", "/channel-studio", "/course-studio"];
export type HeaderWorkspace = { label: string; href: string };

function readWorkspaces(): HeaderWorkspace[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(WORKSPACES_KEY) ?? "[]") as unknown;
    return Array.isArray(stored)
      ? stored.filter(
          (item): item is HeaderWorkspace =>
            Boolean(item) && typeof item.label === "string" && WORKSPACE_HREFS.includes(item.href),
        )
      : [];
  } catch {
    return [];
  }
}

const workspaceListeners = new Set<() => void>();
let workspaceSnapshot: { raw: string; list: HeaderWorkspace[] } = { raw: "", list: [] };
function workspacesSnapshot() {
  let raw = "";
  try {
    raw = sessionStorage.getItem(WORKSPACES_KEY) ?? "";
  } catch {
    raw = "";
  }
  if (raw !== workspaceSnapshot.raw) workspaceSnapshot = { raw, list: readWorkspaces() };
  return workspaceSnapshot.list;
}
const noWorkspaces: HeaderWorkspace[] = [];
function rememberWorkspaces(list: HeaderWorkspace[] | null) {
  try {
    if (list) sessionStorage.setItem(WORKSPACES_KEY, JSON.stringify(list));
    else sessionStorage.removeItem(WORKSPACES_KEY);
  } catch {
    // Storage can be refused; the links then appear once the request answers on each page.
  }
  workspaceListeners.forEach((listener) => listener());
}
let workspaceRequest: Promise<void> | null = null;

/**
 * The Studio workspaces the signed-in member may open (TNGO Studio for owners, Channel Studio
 * for brand and channel teams, Course Studio for instructors), from /api/account/access.
 */
export function useHeaderWorkspaces(signedIn: boolean) {
  const list = useSyncExternalStore(
    (listener) => {
      workspaceListeners.add(listener);
      return () => workspaceListeners.delete(listener);
    },
    workspacesSnapshot,
    () => noWorkspaces,
  );
  useEffect(() => {
    if (!signedIn) {
      workspaceRequest = null;
      if (workspacesSnapshot().length) rememberWorkspaces(null);
      return;
    }
    workspaceRequest ??= fetch("/api/account/access", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) return rememberWorkspaces(null);
        if (!response.ok) return;
        const body = (await response.json()) as { workspaces?: unknown };
        if (!Array.isArray(body.workspaces)) return;
        rememberWorkspaces(
          body.workspaces.filter(
            (item): item is HeaderWorkspace =>
              Boolean(item) &&
              typeof (item as HeaderWorkspace).label === "string" &&
              WORKSPACE_HREFS.includes((item as HeaderWorkspace).href),
          ),
        );
      })
      .catch(() => {
        // Keep what the session already knew; the account page still lists workspaces.
      });
  }, [signedIn]);
  return signedIn ? list : noWorkspaces;
}

function rememberHeaderName(name: string | null) {
  try {
    if (name) localStorage.setItem(HEADER_NAME_KEY, name);
    else localStorage.removeItem(HEADER_NAME_KEY);
  } catch {
    // Private browsing can refuse storage; the header then shows "My account".
  }
}

function rememberedHeaderName() {
  try {
    return localStorage.getItem(HEADER_NAME_KEY);
  } catch {
    return null;
  }
}

/** The site header's account area: Sign in and Join TNGO, or the member's name and menu. */
export function HeaderAccount() {
  const enabled = useContext(CustomerSessionEnabled);
  const publicNavigation = useContext(PublicAccountNavigationEnabled);
  if (enabled && !publicNavigation) return <ClerkHeaderAccount />;
  return <CookieHeaderAccount />;
}

/** Sign in comes back to the page it was pressed on. */
export function headerSignInHref(pathname: string) {
  if (!pathname || pathname === "/" || /^\/sign-(?:in|up)(?:\/|$)/.test(pathname))
    return "/sign-in";
  return `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(pathname))}`;
}

function SignedOutHeaderAccount() {
  const pathname = usePathname() ?? "/";
  return (
    <div className="tngoHeaderAuth">
      <a className="tngoHeaderJoin" href="/sign-up">
        Join
      </a>
      <span className="tngoHeaderAuthSep" aria-hidden="true">
        |
      </span>
      <a className="tngoHeaderGhost" href={headerSignInHref(pathname)}>
        Sign In
      </a>
    </div>
  );
}

function ClerkHeaderAccount() {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const name = isSignedIn ? user.firstName || user.username || null : null;
  useEffect(() => {
    if (!isLoaded) return;
    rememberHeaderName(isSignedIn ? (name ?? "") || null : null);
    // Public pages run without Clerk; their menu's "Sign out" comes here to finish.
    if (isSignedIn && new URLSearchParams(window.location.search).get("sign_out") === "1")
      void signOut({ redirectUrl: "/" });
  }, [isLoaded, isSignedIn, name, signOut]);
  if (!isLoaded) return <CookieHeaderAccount />;
  if (!isSignedIn) return <SignedOutHeaderAccount />;
  return <MemberHeaderAccount name={name} onSignOut={() => signOut({ redirectUrl: "/" })} />;
}

function CookieHeaderAccount() {
  const signedIn = useSyncExternalStore(subscribeCustomerSession, hasCustomerSession, () => false);
  const name = useSyncExternalStore(subscribeCustomerSession, rememberedHeaderName, () => null);
  if (!signedIn) return <SignedOutHeaderAccount />;
  return <MemberHeaderAccount name={name} />;
}

function MemberHeaderAccount({
  name,
  onSignOut,
}: {
  name: string | null;
  onSignOut?: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const label = name || "My account";
  const workspaces = useHeaderWorkspaces(true);
  return (
    <div className="tngoHeaderAccount" ref={root}>
      <button
        type="button"
        className="tngoHeaderAccountButton ph-mask"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls="tngo-header-account-menu"
        aria-label={`Account menu for ${label}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="tngoHeaderAvatar" aria-hidden="true">
          {(name || "Me").slice(0, 1).toUpperCase()}
        </span>
        <span className="tngoHeaderAccountName">{label}</span>
      </button>
      <div
        id="tngo-header-account-menu"
        className="tngoHeaderAccountMenu"
        role="menu"
        hidden={!open}
      >
        {workspaces.map((workspace) => (
          <a
            key={workspace.href}
            role="menuitem"
            className="tngoHeaderWorkspace"
            href={workspace.href}
            onClick={() => setOpen(false)}
          >
            {workspace.label}
          </a>
        ))}
        {workspaces.length > 0 && <hr />}
        {ACCOUNT_LINKS.map((link) => (
          <a key={link.href} role="menuitem" href={link.href} onClick={() => setOpen(false)}>
            {link.label}
          </a>
        ))}
        <hr />
        {onSignOut ? (
          <button
            type="button"
            role="menuitem"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              try {
                rememberHeaderName(null);
                rememberWorkspaces(null);
                await onSignOut();
              } finally {
                setSigningOut(false);
              }
            }}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        ) : (
          <a role="menuitem" href="/account?sign_out=1">
            Sign out
          </a>
        )}
      </div>
    </div>
  );
}

function ClerkSwitchAccount({ className, returnTo }: { className: string; returnTo: string }) {
  const { signOut } = useClerk();
  const [error, setError] = useState("");
  const href = `/sign-in?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`;
  return (
    <>
      <a
        className={className}
        href={href}
        onClick={async (event) => {
          event.preventDefault();
          setError("");
          try {
            await signOut({ redirectUrl: href });
          } catch {
            setError("Could not switch accounts. Try again.");
          }
        }}
      >
        Switch account <b>→</b>
      </a>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function SwitchAccountLink({
  className,
  returnTo,
}: {
  className: string;
  returnTo: string;
}) {
  const enabled = useContext(CustomerSessionEnabled);
  return enabled ? (
    <ClerkSwitchAccount className={className} returnTo={returnTo} />
  ) : (
    <a
      className={className}
      href={`/signout-with-chatgpt?return_to=${encodeURIComponent(safeAccountReturnTo(returnTo))}`}
    >
      Switch account <b>→</b>
    </a>
  );
}

function PublicAccountNavigation() {
  const signedIn = useSyncExternalStore(subscribeCustomerSession, hasCustomerSession, () => false);
  return signedIn ? (
    <a href="/account">My account</a>
  ) : (
    <>
      <a href="/sign-in">Sign in</a>
      <a className="join" href="/sign-up">
        Join TNGO
      </a>
    </>
  );
}

export function AccountNavigation() {
  const enabled = useContext(CustomerSessionEnabled);
  const publicNavigation = useContext(PublicAccountNavigationEnabled);
  if (publicNavigation) return <PublicAccountNavigation />;
  return enabled ? (
    <SignedAccountNavigation />
  ) : (
    <>
      <a href="/account">My account</a>
      <a className="join" href="/sign-up">
        Join TNGO
      </a>
    </>
  );
}

let signUpEventSent = false;

function SignUpCompleted() {
  const { isSignedIn } = useAuth();
  useEffect(() => {
    if (!isSignedIn || signUpEventSent) return;
    signUpEventSent = true;
    captureProductEvent("sign_up_completed", {});
  }, [isSignedIn]);
  return null;
}

function SignInEntry({ destination }: { destination: string }) {
  const { isLoaded, isSignedIn } = useUser();
  if (!isLoaded) return <p role="status">Loading sign-in…</p>;
  return <LoadedSignIn destination={destination} signedIn={isSignedIn} />;
}

function LoadedSignIn({ destination, signedIn }: { destination: string; signedIn: boolean }) {
  // A newly completed sign-in belongs to the mounted widget. On a fresh visit
  // with an existing session Clerk would immediately leave the page again.
  const [arrivedSignedIn] = useState(signedIn);
  if (arrivedSignedIn && signedIn)
    return (
      <div className="accountDetails">
        <p>You’re signed in.</p>
        <div className="accountChoices">
          <a className="accountPrimary" href={destination}>
            Continue
          </a>
          <ClerkSwitchAccount className="accountSecondary accountSwitch" returnTo={destination} />
        </div>
      </div>
    );
  return (
    <SignIn
      routing="hash"
      signUpUrl={`/sign-up?return_to=${encodeURIComponent(destination)}`}
      forceRedirectUrl={destination}
      signUpForceRedirectUrl={destination}
    />
  );
}

export function AccountPanel({ mode, returnTo }: AccountPanelProps) {
  const destination = safeAccountReturnTo(returnTo);
  const query = `?return_to=${encodeURIComponent(destination)}`;
  return (
    <>
      {mode === "sign-in" ? (
        <SignInEntry destination={destination} />
      ) : mode === "sign-up" ? (
        <>
          <SignUp
            routing="hash"
            signInUrl={`/sign-in${query}`}
            forceRedirectUrl={destination}
            signInForceRedirectUrl={destination}
          />
          <SignUpCompleted />
        </>
      ) : (
        <SignedInAccount returnTo={destination} />
      )}
    </>
  );
}
