"use client";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  customerSessionAccountId,
  subscribeCustomerSession,
} from "../../lib/client/customer-session";

type FollowState = {
  endpoint: string;
  accountId: string | null;
  following: boolean;
  pending: boolean;
  failed: boolean;
};
type FollowScope = {
  endpoint: string;
  accountId: string | null;
  active: boolean;
  revision: number;
  busy: boolean;
  read: AbortController;
};

// The intent belongs to the tab that initiated sign-in and expires if it is abandoned.
const intentKey = "tngo.followAfterSignIn";
function pendingFollow(endpoint: string) {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(intentKey) ?? "null");
    return stored?.endpoint === endpoint && stored.expires > Date.now();
  } catch {
    return false;
  }
}
function rememberFollow(endpoint: string) {
  try {
    window.sessionStorage.setItem(
      intentKey,
      JSON.stringify({ endpoint, expires: Date.now() + 30 * 60_000 }),
    );
  } catch {
    /* Storage may be disabled. Sign-in still returns to the channel. */
  }
}

export function BrandFollow({
  slug,
  kind = "brands",
}: {
  slug: string;
  kind?: "brands" | "creators" | "businesses";
}) {
  const accountId = useSyncExternalStore(
    subscribeCustomerSession,
    customerSessionAccountId,
    () => null,
  );
  const endpoint = `/api/account/${kind}/${encodeURIComponent(slug)}/follow`;
  const scopeKey = JSON.stringify([endpoint, accountId]);
  const empty = { endpoint, accountId, following: false, pending: false, failed: false };
  const [state, setState] = useState<FollowState>(empty);
  const scopeRef = useRef<FollowScope | null>(null);
  const committedScope = useRef<string | null>(scopeKey);
  const { following, pending, failed } =
    state.endpoint === endpoint && state.accountId === accountId ? state : empty;

  // Reject old-route redirects as soon as the new route commits, even before
  // passive-effect cleanup runs. No network work is performed in layout.
  useLayoutEffect(() => {
    committedScope.current = scopeKey;
    return () => {
      committedScope.current = null;
    };
  }, [endpoint, accountId, scopeKey]);

  useEffect(() => {
    const scope: FollowScope = {
      endpoint,
      accountId,
      active: true,
      revision: 0,
      busy: false,
      read: new AbortController(),
    };
    scopeRef.current = scope;
    const revision = scope.revision;
    // Signed out: nothing to read (the first click still sends the visitor to sign in).
    if (!accountId)
      return () => {
        scope.active = false;
        scope.read.abort();
      };
    const resume = pendingFollow(endpoint);
    scope.busy = resume;
    const options: RequestInit = resume
      ? { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" }
      : {};
    const current = () =>
      scope.active &&
      committedScope.current === scopeKey &&
      !scope.read.signal.aborted &&
      scope.revision === revision;
    void fetch(endpoint, { ...options, signal: scope.read.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("FOLLOW_FAILED");
        const data = (await response.json()) as { following?: boolean };
        if (!current()) return;
        if (resume && pendingFollow(endpoint)) window.sessionStorage.removeItem(intentKey);
        setState({
          endpoint,
          accountId,
          following: data.following === true,
          pending: false,
          failed: false,
        });
      })
      .catch(() => {
        if (resume && current())
          setState({ endpoint, accountId, following: false, pending: false, failed: true });
      })
      .finally(() => {
        if (resume) scope.busy = false;
      });
    return () => {
      scope.active = false;
      scope.read.abort();
    };
  }, [endpoint, accountId, scopeKey]);

  async function follow() {
    const scope = scopeRef.current;
    if (
      !scope?.active ||
      scope.endpoint !== endpoint ||
      scope.accountId !== accountId ||
      committedScope.current !== scopeKey ||
      scope.busy
    )
      return;
    const live = () =>
      scope.active && scopeRef.current === scope && committedScope.current === scopeKey;
    scope.busy = true;
    scope.revision++;
    scope.read.abort();
    setState({ endpoint, accountId, following, pending: true, failed: false });
    try {
      const response = await fetch(endpoint, {
        method: following ? "DELETE" : "PUT",
        headers: { "content-type": "application/json" },
        body: "{}",
        credentials: "same-origin",
      });
      if (!live()) return;
      if (response.status === 401) {
        if (!following) rememberFollow(endpoint);
        window.location.assign(`/sign-in?return_to=${encodeURIComponent("/" + kind + "/" + slug)}`);
        return;
      }
      if (!response.ok) throw new Error("FOLLOW_FAILED");
      const data = (await response.json()) as { following?: boolean };
      if (pendingFollow(endpoint)) window.sessionStorage.removeItem(intentKey);
      if (live())
        setState({
          endpoint,
          accountId,
          following: data.following === true,
          pending: false,
          failed: false,
        });
    } catch {
      if (live()) setState({ endpoint, accountId, following, pending: false, failed: true });
    } finally {
      scope.busy = false;
      if (live()) setState((previous) => ({ ...previous, pending: false }));
    }
  }

  return (
    <button
      className="tv-btn-lime"
      aria-pressed={following}
      disabled={pending}
      data-member-action="follow"
      onClick={() => void follow()}
      data-tv-focus=""
    >
      {failed ? "Retry" : following ? "Following" : "Follow"}
    </button>
  );
}
