"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import "./brand-access.css";
import "./channel-workspace.css";

type Channel = { id: string; slug: string; name: string };
type Invitation = {
  id: string;
  channelId: string;
  channelName: string;
  invitedEmail: string;
  role: BrandRole;
  status: string;
  expiresAt: string;
  version: number;
  createdAt: string;
};
type Membership = {
  id: string;
  channelId: string;
  channelName: string;
  userEmail: string;
  role: BrandRole;
  status: string;
  activatedAt: string | null;
  suspendedAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
  version: number;
};
type BrandRole = "brand_admin" | "brand_editor" | "brand_viewer";
type ChannelStudioType = "manufacturer" | "creator" | "range" | "instructor" | "business";
type AccessResponse = { channels: Channel[]; invitations: Invitation[]; memberships: Membership[] };

const roleCopy: Record<BrandRole, { label: string; description: string }> = {
  brand_admin: {
    label: "Channel administrator",
    description:
      "Public-link submissions, secure destination setup, planning and final confirmation.",
  },
  brand_editor: {
    label: "Channel editor",
    description:
      "Read the verified media library, submit public links and prepare exact distribution plans.",
  },
  brand_viewer: {
    label: "Channel viewer",
    description: "Read-only access to the private official-channel workspace.",
  },
};

export default function BrandAccessAdminPage() {
  const [data, setData] = useState<AccessResponse>({
    channels: [],
    invitations: [],
    memberships: [],
  });
  const [channelId, setChannelId] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<BrandRole>("brand_editor");
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [acceptanceLink, setAcceptanceLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [workspaceSlug, setWorkspaceSlug] = useState("");
  const [workspaceType, setWorkspaceType] = useState<ChannelStudioType>("manufacturer");
  const [workspaceDescription, setWorkspaceDescription] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/studio/brand-access", { cache: "no-store" });
    const payload = (await response.json()) as Partial<AccessResponse> & { message?: string };
    if (!response.ok) throw new Error(payload.message ?? "Channel access could not be loaded.");
    const normalized: AccessResponse = {
      channels: Array.isArray(payload.channels) ? payload.channels : [],
      invitations: Array.isArray(payload.invitations) ? payload.invitations : [],
      memberships: Array.isArray(payload.memberships) ? payload.memberships : [],
    };
    setData(normalized);
    setChannelId((current) => current || normalized.channels[0]?.id || "");
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      void load()
        .catch((reason: unknown) =>
          setError(
            reason instanceof Error ? reason.message : "Channel access could not be loaded.",
          ),
        )
        .finally(() => setLoading(false));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [load]);

  const activeMembers = useMemo(
    () => data.memberships.filter((membership) => membership.status === "active").length,
    [data.memberships],
  );
  const pendingInvitations = useMemo(
    () => data.invitations.filter((invitation) => invitation.status === "pending").length,
    [data.invitations],
  );

  async function createWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (workspaceName.trim().length < 2 || working) return;
    setWorking("workspace");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/channel-workspaces", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: workspaceName.trim(),
          slug: workspaceSlug.trim() || undefined,
          channelType: workspaceType,
          description: workspaceDescription.trim(),
        }),
      });
      const payload = (await response.json()) as {
        message?: string;
        workspace?: { id: string; name: string; slug: string };
      };
      if (!response.ok || !payload.workspace)
        throw new Error(payload.message ?? "The channel workspace could not be created.");
      setWorkspaceName("");
      setWorkspaceSlug("");
      setWorkspaceDescription("");
      await load();
      setChannelId(payload.workspace.id);
      setNotice(
        `${payload.workspace.name} now has a private Channel Studio workspace. Verification and public release remain separate.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The channel workspace could not be created.",
      );
    } finally {
      setWorking("");
    }
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!channelId || !email.trim() || working) return;
    setWorking("invite");
    setError("");
    setNotice("");
    setAcceptanceLink("");
    setCopied(false);
    try {
      const response = await fetch("/api/studio/brand-access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channelId, email, role, expiresInDays }),
      });
      const payload = (await response.json()) as {
        message?: string;
        acceptancePath?: string;
        invitation?: { invitedEmail: string; channelName: string };
      };
      if (!response.ok || !payload.acceptancePath || !payload.invitation) {
        throw new Error(payload.message ?? "The invitation could not be created.");
      }
      setAcceptanceLink(new URL(payload.acceptancePath, window.location.origin).toString());
      setNotice(
        `Invitation created for ${payload.invitation.invitedEmail} · ${payload.invitation.channelName}.`,
      );
      setEmail("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The invitation could not be created.");
    } finally {
      setWorking("");
    }
  }

  async function copyAcceptanceLink() {
    if (!acceptanceLink) return;
    try {
      await navigator.clipboard.writeText(acceptanceLink);
      setCopied(true);
    } catch {
      setError("Copying was blocked. Select the one-time link manually.");
    }
  }

  async function revokeInvitation(invitation: Invitation) {
    if (!window.confirm(`Revoke the pending invitation for ${invitation.invitedEmail}?`)) return;
    setWorking(invitation.id);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/brand-access/invitations/${encodeURIComponent(invitation.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "revoke", expectedVersion: invitation.version }),
        },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "The invitation could not be revoked.");
      setNotice(`Invitation for ${invitation.invitedEmail} revoked.`);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The invitation could not be revoked.");
    } finally {
      setWorking("");
    }
  }

  async function changeMembership(membership: Membership, action: "suspend" | "resume" | "revoke") {
    const confirmed = window.confirm(
      action === "suspend"
        ? `Suspend ${membership.userEmail}'s access to ${membership.channelName}?`
        : action === "resume"
          ? `Resume ${membership.userEmail}'s access to ${membership.channelName}?`
          : `Permanently revoke ${membership.userEmail}'s access to ${membership.channelName}?`,
    );
    if (!confirmed) return;
    const reason =
      action === "revoke"
        ? window.prompt(
            "Record a short revocation reason for the audit trail:",
            "Owner revoked access",
          )
        : "";
    if (action === "revoke" && (!reason || reason.trim().length < 3)) return;

    setWorking(membership.id);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/brand-access/memberships/${encodeURIComponent(membership.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action, expectedVersion: membership.version, reason }),
        },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "The membership could not be changed.");
      setNotice(
        `${membership.userEmail} was ${action === "suspend" ? "suspended" : action === "resume" ? "resumed" : "revoked"}.`,
      );
      await load();
    } catch (reasonValue) {
      setError(
        reasonValue instanceof Error ? reasonValue.message : "The membership could not be changed.",
      );
    } finally {
      setWorking("");
    }
  }

  return (
    <main className="brandAccessShell">
      <aside className="brandAccessRail">
        <Link className="brandAccessLogo" href="/" aria-label="TNGO TV home">
          <img src="/branding/tngo-white.png" alt="TNGO" />
          <span>ACCESS</span>
        </Link>
        <nav aria-label="Operations Room navigation">
          <Link href="/studio">Control room</Link>
          <Link href="/studio/intake">Media intake</Link>
          <Link href="/studio/enquiries">Brand enquiries</Link>
          <Link className="current" href="/studio/channel-access">
            Channel access
          </Link>
        </nav>
        <div className="brandAccessBoundary">
          <b>OWNER CONTROLLED</b>
          <span>
            Channel access never grants TNGO organization membership, Site ownership or newsroom
            access.
          </span>
        </div>
      </aside>

      <div className="brandAccessMain">
        <header className="brandAccessHeader">
          <div>
            <p>OPERATIONS ROOM · IDENTITY</p>
            <h1>Channel access</h1>
          </div>
          <Link href="/channel-studio">Preview Channel Studio ↗</Link>
        </header>

        {error && (
          <div className="brandAccessAlert error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="brandAccessAlert success" role="status">
            {notice}
          </div>
        )}

        <section className="brandAccessMetrics" aria-label="Channel-access status">
          <article>
            <span>Managed channels</span>
            <strong>{data.channels.length || "—"}</strong>
          </article>
          <article>
            <span>Active members</span>
            <strong>{activeMembers}</strong>
          </article>
          <article>
            <span>Pending invitations</span>
            <strong>{pendingInvitations}</strong>
          </article>
          <article>
            <span>Invitation lifetime</span>
            <strong>≤ 7d</strong>
          </article>
        </section>

        <form className="brandAccessPanel workspaceCreatePanel" onSubmit={createWorkspace}>
          <div className="panelHeading">
            <div>
              <p>STANDARD CHANNEL TEMPLATE</p>
              <h2>Create a Channel Studio workspace</h2>
            </div>
            <span>Owner only</span>
          </div>
          <div className="workspaceCreateGrid">
            <label>
              Channel name
              <input
                value={workspaceName}
                onChange={(event) => setWorkspaceName(event.target.value)}
                minLength={2}
                maxLength={100}
                placeholder="Channel or creator name"
                required
              />
            </label>
            <label>
              Channel type
              <select
                value={workspaceType}
                onChange={(event) => setWorkspaceType(event.target.value as ChannelStudioType)}
              >
                <option value="manufacturer">Brand</option>
                <option value="creator">Creator</option>
                <option value="range">Range</option>
                <option value="instructor">Instructor</option>
                <option value="business">Business</option>
              </select>
            </label>
            <label>
              URL slug <small>Optional — generated from the name</small>
              <input
                value={workspaceSlug}
                onChange={(event) => setWorkspaceSlug(event.target.value)}
                maxLength={80}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                placeholder="honest-outlaw"
              />
            </label>
            <label className="workspaceDescription">
              Description <small>Optional · 600 characters</small>
              <textarea
                value={workspaceDescription}
                onChange={(event) => setWorkspaceDescription(event.target.value)}
                maxLength={600}
                rows={2}
                placeholder="What viewers should expect from this channel"
              />
            </label>
          </div>
          <div className="workspaceCreateFoot">
            <p>
              Creates the private standard template only. It does not verify, publish or invite
              anyone automatically.
            </p>
            <button
              type="submit"
              disabled={working === "workspace" || workspaceName.trim().length < 2}
            >
              {working === "workspace" ? "Creating workspace…" : "Create private workspace"}
            </button>
          </div>
        </form>

        <section className="brandAccessGrid">
          <form className="brandAccessPanel invitePanel" onSubmit={invite}>
            <div className="panelHeading">
              <div>
                <p>CHANNEL GRANT</p>
                <h2>Create a one-time invitation</h2>
              </div>
              <span>Owner only</span>
            </div>
            <label>
              Channel Studio workspace
              <select
                value={channelId}
                onChange={(event) => setChannelId(event.target.value)}
                required
              >
                {data.channels.map((channel) => (
                  <option value={channel.id} key={channel.id}>
                    {channel.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Invited email
              <input
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="name@brand.example"
                required
              />
            </label>
            <label>
              Role
              <select value={role} onChange={(event) => setRole(event.target.value as BrandRole)}>
                {Object.entries(roleCopy).map(([value, copy]) => (
                  <option value={value} key={value}>
                    {copy.label}
                  </option>
                ))}
              </select>
              <small>{roleCopy[role].description}</small>
            </label>
            <label>
              Expires after
              <select
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Number(event.target.value))}
              >
                {[1, 2, 3, 5, 7].map((days) => (
                  <option value={days} key={days}>
                    {days} {days === 1 ? "day" : "days"}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" disabled={working === "invite" || !channelId || !email.trim()}>
              {working === "invite" ? "Creating secure invitation…" : "Create invitation"}
            </button>
            <p className="panelRule">
              The raw token appears once in a URL fragment. Only its SHA-256 digest is stored.
            </p>
          </form>

          <section className="brandAccessPanel assurancePanel">
            <div className="panelHeading">
              <div>
                <p>HARD BOUNDARIES</p>
                <h2>What this grants</h2>
              </div>
            </div>
            {[
              "One authorised channel",
              "Private Channel Studio workspace",
              "Role-limited media and planning tools",
              "Audited access lifecycle",
            ].map((item) => (
              <div className="assuranceRow" key={item}>
                <span>{item}</span>
                <b>YES</b>
              </div>
            ))}
            {[
              "TNGO organization ownership",
              "Newsroom or editorial controls",
              "Automatic publishing or syndication",
              "Other channels’ data",
            ].map((item) => (
              <div className="assuranceRow denied" key={item}>
                <span>{item}</span>
                <b>NEVER</b>
              </div>
            ))}
          </section>
        </section>

        {acceptanceLink && (
          <section className="oneTimeLink" aria-live="polite">
            <div>
              <p>ONE-TIME SECRET</p>
              <h2>Copy this acceptance link now</h2>
              <span>It will not be shown again after this page is refreshed.</span>
            </div>
            <input
              value={acceptanceLink}
              readOnly
              aria-label="One-time invitation acceptance link"
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" onClick={() => void copyAcceptanceLink()}>
              {copied ? "Copied" : "Copy secure link"}
            </button>
          </section>
        )}

        <section className="brandAccessPanel registryPanel">
          <div className="panelHeading">
            <div>
              <p>ACTIVE DIRECTORY</p>
              <h2>Channel members</h2>
            </div>
            <span>{data.memberships.length} records</span>
          </div>
          {loading ? (
            <div className="emptyState">Loading secure access records…</div>
          ) : data.memberships.length === 0 ? (
            <div className="emptyState">No channel memberships have been activated.</div>
          ) : (
            <div className="accessTable">
              {data.memberships.map((membership) => (
                <article key={membership.id}>
                  <div>
                    <b>{membership.userEmail}</b>
                    <span>{membership.channelName}</span>
                  </div>
                  <div>
                    <b>{roleCopy[membership.role]?.label ?? membership.role}</b>
                    <span>Version {membership.version}</span>
                  </div>
                  <i className={membership.status}>{membership.status}</i>
                  <div className="rowActions">
                    {membership.status === "active" && (
                      <button
                        type="button"
                        disabled={working === membership.id}
                        onClick={() => void changeMembership(membership, "suspend")}
                      >
                        Suspend
                      </button>
                    )}
                    {membership.status === "suspended" && (
                      <button
                        type="button"
                        disabled={working === membership.id}
                        onClick={() => void changeMembership(membership, "resume")}
                      >
                        Resume
                      </button>
                    )}
                    {new Set(["active", "suspended"]).has(membership.status) && (
                      <button
                        className="danger"
                        type="button"
                        disabled={working === membership.id}
                        onClick={() => void changeMembership(membership, "revoke")}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="brandAccessPanel registryPanel">
          <div className="panelHeading">
            <div>
              <p>INVITATION JOURNAL</p>
              <h2>Issued invitations</h2>
            </div>
            <span>No token values retained</span>
          </div>
          {data.invitations.length === 0 ? (
            <div className="emptyState">No invitations have been issued.</div>
          ) : (
            <div className="accessTable invitationTable">
              {data.invitations.map((invitation) => (
                <article key={invitation.id}>
                  <div>
                    <b>{invitation.invitedEmail}</b>
                    <span>{invitation.channelName}</span>
                  </div>
                  <div>
                    <b>{roleCopy[invitation.role]?.label ?? invitation.role}</b>
                    <span>Expires {new Date(invitation.expiresAt).toLocaleString()}</span>
                  </div>
                  <i className={invitation.status}>{invitation.status}</i>
                  <div className="rowActions">
                    {invitation.status === "pending" && (
                      <button
                        className="danger"
                        type="button"
                        disabled={working === invitation.id}
                        onClick={() => void revokeInvitation(invitation)}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
