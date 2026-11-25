"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { hasCustomerSession } from "../../lib/client/customer-session";

type FollowState = { endpoint: string; following: boolean; pending: boolean; failed: boolean };
type FollowScope = { endpoint: string; active: boolean; revision: number; busy: boolean; read: AbortController };

export function BrandFollow({ slug, kind="brands" }: { slug: string;kind?:"brands"|"creators"|"businesses" }) {
  const endpoint = `/api/account/${kind}/${encodeURIComponent(slug)}/follow`;
  const empty = { endpoint, following: false, pending: false, failed: false };
  const [state, setState] = useState<FollowState>(empty);
  const scopeRef = useRef<FollowScope | null>(null);
  const committedEndpoint = useRef<string | null>(endpoint);
  const { following, pending, failed } = state.endpoint === endpoint ? state : empty;

  // Reject old-route redirects as soon as the new route commits, even before
  // passive-effect cleanup runs. No network work is performed in layout.
  useLayoutEffect(() => {
    committedEndpoint.current = endpoint;
    return () => { committedEndpoint.current = null; };
  }, [endpoint]);

  useEffect(() => {
    const scope: FollowScope = { endpoint, active: true, revision: 0, busy: false, read: new AbortController() };
    scopeRef.current = scope;
    const revision = scope.revision;
    // Signed out: nothing to read (the first click still sends the visitor to sign in).
    if (!hasCustomerSession()) return () => { scope.active = false; scope.read.abort(); };
    void fetch(endpoint, { signal: scope.read.signal, cache: "no-store" }).then(async response => {
      const data = await response.json() as { following?: boolean };
      if (response.ok && scope.active && committedEndpoint.current === endpoint && !scope.read.signal.aborted && scope.revision === revision) {
        setState({ endpoint, following: data.following === true, pending: false, failed: false });
      }
    }).catch(() => {});
    return () => { scope.active = false; scope.read.abort(); };
  }, [endpoint]);

  async function follow() {
    const scope = scopeRef.current;
    if (!scope?.active || scope.endpoint !== endpoint || committedEndpoint.current !== endpoint || scope.busy) return;
    const live = () => scope.active && scopeRef.current === scope && committedEndpoint.current === endpoint;
    scope.busy = true;
    scope.revision++;
    scope.read.abort();
    setState({ endpoint, following, pending: true, failed: false });
    try {
      const response = await fetch(endpoint, { method: following ? "DELETE" : "PUT", headers: { "content-type": "application/json" }, body: "{}", credentials: "same-origin" });
      if (!live()) return;
      if (response.status === 401) { window.location.assign(`/sign-in?return_to=${encodeURIComponent("/"+kind+"/" + slug)}`); return; }
      if (!response.ok) throw new Error("FOLLOW_FAILED");
      const data = await response.json() as { following?: boolean };
      if (live()) setState({ endpoint, following: data.following === true, pending: false, failed: false });
    } catch {
      if (live()) setState({ endpoint, following, pending: false, failed: true });
    } finally {
      scope.busy = false;
      if (live()) setState(previous => ({ ...previous, pending: false }));
    }
  }

  return <button className="channelButton" aria-pressed={following} disabled={pending} onClick={() => void follow()} data-tv-focus="">{failed ? "Retry" : following ? "Following" : "Follow"}</button>;
}
