"use client";
import { useEffect, useState, type FormEvent } from "react";
import { FunnelCard } from "./funnel-card";
import { BulkInvites } from "./bulk-invites";
import {
  invitationRoles,
  invitationRoleLabels,
  type InvitationRole,
} from "../../../lib/domain/invitations";
type Invite = {
  id: string;
  accountUserId: string | null;
  role: InvitationRole;
  brand: string | null;
  status: string;
  createdAt?: string | null;
  acceptedAt?: string | null;
  updatedAt?: string | null;
  expiresAt: string;
  revision: number | null;
  decision: "grant" | "revoke" | null;
  membershipEnds: number | null;
};
type Data = {
  invites: Invite[];
  brands: { id: string; name: string }[];
  waitlist: { id: string; role: InvitationRole; notifiedAt: string | null }[];
  mailAvailable: boolean;
};
export function InvitationAdmin() {
  const [data, setData] = useState<Data | null>(null),
    [role, setRole] = useState<InvitationRole>("viewer"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [link, setLink] = useState("");
  async function load() {
    const response = await fetch("/api/studio/invitations", { cache: "no-store" });
    if (!response.ok) throw Error("Access unavailable.");
    setData((await response.json()) as Data);
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/studio/invitations", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Access unavailable.");
        setData((await response.json()) as Data);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setMessage(reason.message);
      });
    return () => controller.abort();
  }, []);
  async function action(payload: Record<string, unknown>) {
    const response = await fetch("/api/studio/invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
      result = (await response.json()) as {
        message?: string;
        next: string;
        sent?: boolean;
        acceptanceLink?: string;
      };
    if (!response.ok) throw Error(result.message ?? "Please try again.");
    if (result.acceptanceLink) setLink(result.acceptanceLink);
    if (result.sent === false) setMessage("Email delivery unavailable.");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    setLink("");
    const fields = new FormData(event.currentTarget),
      emails = String(fields.get("emails") ?? "")
        .split(/[\s,;]+/)
        .filter(Boolean);
    if (emails.length > 25) {
      setMessage("Add up to 25 emails.");
      setBusy(false);
      return;
    }
    try {
      for (const email of [...new Set(emails.map((value) => value.toLowerCase()))])
        await action({ action: "send", email, role, brand: fields.get("brand") });
      await load();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function membership(event: FormEvent<HTMLFormElement>, invite: Invite) {
    event.preventDefault();
    if (busy) return;
    const days = Number(new FormData(event.currentTarget).get("days"));
    const revoke = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "revoke";
    const recipient = invite.accountUserId ?? invite.id;
    if (
      !window.confirm(
        (revoke
          ? "Revoke complimentary membership"
          : "Grant complimentary membership " +
            (days ? "for " + days + " days from today" : "until revoked")) +
          " for " +
          recipient +
          "? Existing billing stays unchanged.",
      )
    )
      return;
    setBusy(true);
    try {
      await action({
        action: revoke ? "revokeMembership" : "grantMembership",
        id: invite.id,
        revision: invite.revision ?? 0,
        days: revoke ? 0 : days,
        confirm: true,
      });
      setMessage(revoke ? "Complimentary membership revoked." : "Complimentary membership saved.");
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function change(actionName: "resend" | "revoke", invite: Invite) {
    if (busy) return;
    const replacesLiveLink = actionName === "resend" && invite.status === "invited";
    if (replacesLiveLink && !window.confirm("Resend this invitation and replace its current link?"))
      return;
    setBusy(true);
    setMessage("");
    setLink("");
    try {
      await action({
        action: actionName,
        id: invite.id,
        ...(replacesLiveLink ? { confirm: true } : {}),
      });
      await load();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <FunnelCard />
      <BulkInvites />
      <form className="invitationForm" onSubmit={submit}>
        <label>
          Email addresses
          <textarea name="emails" rows={3} maxLength={6400} required />
        </label>
        <label>
          Role
          <select value={role} onChange={(event) => setRole(event.target.value as InvitationRole)}>
            {invitationRoles.map((value) => (
              <option key={value} value={value}>
                {invitationRoleLabels[value]}
              </option>
            ))}
          </select>
        </label>
        {role === "brand" && (
          <label>
            Brand
            <select name="brand" required>
              <option value="">Choose a brand</option>
              {data?.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button disabled={busy || !data}>{busy ? "Saving…" : "Send invitations"}</button>
      </form>
      {message && <p role="status">{message}</p>}
      {link && (
        <div className="invitationDelivery">
          <label>
            Invitation link
            <input
              aria-label="Invitation link"
              value={link}
              readOnly
              onFocus={(event) => event.target.select()}
            />
          </label>
        </div>
      )}
      <h2>Invitations</h2>
      <p>
        For VIPs, invite a Viewer. For brand teams, invite a Brand. Complimentary access begins
        after acceptance and keeps existing billing and verification requirements unchanged.
      </p>
      <div className="invitationList">
        {data?.invites.map((invite) => (
          <article key={invite.id}>
            <div>
              <strong>{invite.accountUserId ?? invite.id}</strong>
              <small>
                {invitationRoleLabels[invite.role]}
                {invite.brand ? ` · ${invite.brand}` : ""}
              </small>
              <small>
                {[
                  invite.status,
                  invite.createdAt ? `Sent ${new Date(invite.createdAt).toLocaleDateString()}` : "",
                  invite.status === "accepted" && invite.acceptedAt
                    ? `Accepted ${new Date(invite.acceptedAt).toLocaleDateString()}`
                    : "",
                  invite.status === "revoked" && invite.updatedAt
                    ? `Revoked ${new Date(invite.updatedAt).toLocaleDateString()}`
                    : "",
                  invite.expiresAt
                    ? `${invite.status === "expired" ? "Expired" : "Expires"} ${new Date(invite.expiresAt).toLocaleDateString()}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </div>
            {invite.status === "invited" && (
              <form
                className="invitationForm"
                onSubmit={(event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  setBusy(true);
                  void action({
                    action: "bind",
                    id: invite.id,
                    accountUserId: fields.get("accountUserId"),
                    evidenceReference: fields.get("evidenceReference"),
                    confirm: fields.get("confirmed") === "on",
                  })
                    .then(() => {
                      setMessage("Intended account bound. The recipient can now accept.");
                      return load();
                    })
                    .catch((error) =>
                      setMessage(error instanceof Error ? error.message : "Binding unavailable."),
                    )
                    .finally(() => setBusy(false));
                }}
              >
                <label>
                  Verified Trigger account
                  <input
                    name="accountUserId"
                    required
                    pattern="trigger:[A-Za-z0-9._:-]+"
                    autoComplete="off"
                  />
                </label>
                <label>
                  Owner review reference
                  <input name="evidenceReference" required maxLength={200} autoComplete="off" />
                </label>
                <label>
                  <input type="checkbox" name="confirmed" required />I verified this exact account
                  is the intended recipient.
                </label>
                <button disabled={busy}>Bind verified recipient</button>
              </form>
            )}
            {["invited", "accepted"].includes(invite.status) && (
              <form onSubmit={(event) => void membership(event, invite)}>
                <p>
                  {invite.decision === "grant"
                    ? (invite.status === "invited" ? "Pending acceptance" : "Complimentary") +
                      " · " +
                      (invite.membershipEnds
                        ? "Ends " + new Date(invite.membershipEnds).toLocaleString()
                        : "Until revoked")
                    : "No complimentary access"}
                </p>
                <label>
                  Days from today (0 for unlimited)
                  <input name="days" type="number" min="0" max="36500" defaultValue="0" required />
                </label>
                <button disabled={busy} value="grant">
                  Grant complimentary membership
                </button>
                {invite.decision === "grant" && (
                  <button disabled={busy} value="revoke" formNoValidate>
                    Revoke complimentary access
                  </button>
                )}
              </form>
            )}
            <div className="invitationActions">
              {["invited", "expired", "failed"].includes(invite.status) && (
                <button disabled={busy} onClick={() => void change("resend", invite)}>
                  Resend
                </button>
              )}
              {invite.status === "invited" && (
                <button disabled={busy} onClick={() => void change("revoke", invite)}>
                  Revoke
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      <h2>Access requests</h2>
      <div className="invitationList">
        {data?.waitlist.map((request) => (
          <article key={request.id}>
            <strong>{request.id}</strong>
            <span>{invitationRoleLabels[request.role]}</span>
            <small>{request.notifiedAt ? "Owner notified" : "Owner notification pending"}</small>
          </article>
        ))}
      </div>
    </>
  );
}
