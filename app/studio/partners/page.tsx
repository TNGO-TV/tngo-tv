"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { PartnerMessageCreative, type PublicPartnerMessage } from "../../homepage-partner-slot";
import "./partners.css";

type OwnerMessage = PublicPartnerMessage & {
  internalName: string;
  desktopAssetId: string | null;
  assetFilename: string | null;
  destinationUrl: string | null;
  destinationHost: string | null;
  position: number;
  status: "draft" | "scheduled" | "active" | "paused" | "archived";
  startsAt: string | null;
  endsAt: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  impressions: number;
  clicks: number;
};

type MessageForm = {
  internalName: string;
  partnerName: string;
  disclosureLabel: PublicPartnerMessage["disclosureLabel"];
  headline: string;
  body: string;
  ctaLabel: string;
  desktopAssetId: string;
  assetUrl: string;
  altText: string;
  destinationUrl: string;
  slotKey: PublicPartnerMessage["slotKey"];
  position: number;
  presentationTheme: PublicPartnerMessage["presentationTheme"];
  status: OwnerMessage["status"];
  startsAt: string;
  endsAt: string;
  version: number;
};

const slotLabels: Record<PublicPartnerMessage["slotKey"], string> = {
  home_after_origin: "After TNGO Origin",
  home_after_hunting: "After Hunting the World",
  home_before_events: "Before Events",
};

const emptyForm = (): MessageForm => ({
  internalName: "",
  partnerName: "",
  disclosureLabel: "partner_message",
  headline: "",
  body: "",
  ctaLabel: "",
  desktopAssetId: "",
  assetUrl: "",
  altText: "",
  destinationUrl: "",
  slotKey: "home_after_origin",
  position: 100,
  presentationTheme: "signal",
  status: "draft",
  startsAt: "",
  endsAt: "",
  version: 1,
});

export default function PartnerMessagesStudio() {
  const [messages, setMessages] = useState<OwnerMessage[]>([]);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState<MessageForm>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [createKey, setCreateKey] = useState(() => crypto.randomUUID());
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [publicationConfirmed, setPublicationConfirmed] = useState(false);

  function editForm(next: MessageForm) {
    setForm(next);
    setPublicationConfirmed(false);
  }

  const loadMessages = useCallback(async () => {
    const response = await fetch("/api/studio/partner-messages", { cache: "no-store" });
    const payload = (await response.json()) as { messages?: OwnerMessage[]; message?: string };
    if (!response.ok || !payload.messages) {
      throw new Error(payload.message ?? "Partner messages could not be loaded.");
    }
    setMessages(payload.messages);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await loadMessages();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Partner messages could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [loadMessages]);

  useEffect(() => {
    // Data arrives asynchronously after the page is mounted.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessages()
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error ? reason.message : "Partner messages could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [loadMessages]);

  const totals = useMemo(
    () => ({
      live: messages.filter(
        (message) => message.status === "active" || message.status === "scheduled",
      ).length,
      drafts: messages.filter((message) => message.status === "draft").length,
      impressions: messages.reduce((total, message) => total + message.impressions, 0),
      clicks: messages.reduce((total, message) => total + message.clicks, 0),
    }),
    [messages],
  );
  const selectedFilePreview = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);

  useEffect(() => {
    return () => {
      if (selectedFilePreview) URL.revokeObjectURL(selectedFilePreview);
    };
  }, [selectedFilePreview]);

  function editMessage(message: OwnerMessage) {
    setPublicationConfirmed(false);
    setEditingId(message.id);
    setFile(null);
    setForm({
      internalName: message.internalName,
      partnerName: message.partnerName,
      disclosureLabel: message.disclosureLabel,
      headline: message.headline,
      body: message.body,
      ctaLabel: message.ctaLabel,
      desktopAssetId: message.desktopAssetId ?? "",
      assetUrl: message.assetUrl ?? "",
      altText: message.altText,
      destinationUrl: message.destinationUrl ?? "",
      slotKey: message.slotKey,
      position: message.position,
      presentationTheme: message.presentationTheme,
      status: message.status,
      startsAt: dateTimeInput(message.startsAt),
      endsAt: dateTimeInput(message.endsAt),
      version: message.version,
    });
    setNotice("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startNew() {
    setPublicationConfirmed(false);
    setEditingId("");
    setForm(emptyForm());
    setFile(null);
    setCreateKey(crypto.randomUUID());
    setNotice("");
    setError("");
  }

  async function saveMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      let desktopAssetId = form.desktopAssetId || null;
      let assetUrl = form.assetUrl;
      if (file) {
        const upload = new FormData();
        upload.set("file", file);
        const assetResponse = await fetch("/api/studio/partner-assets", {
          method: "POST",
          body: upload,
        });
        const assetPayload = (await assetResponse.json()) as {
          asset?: { id: string; assetUrl: string };
          message?: string;
        };
        if (!assetResponse.ok || !assetPayload.asset) {
          throw new Error(assetPayload.message ?? "Banner artwork could not be uploaded.");
        }
        desktopAssetId = assetPayload.asset.id;
        assetUrl = assetPayload.asset.assetUrl;
      }

      const requestBody = {
        publicationConfirmed,
        internalName: form.internalName,
        partnerName: form.partnerName,
        disclosureLabel: form.disclosureLabel,
        headline: form.headline,
        body: form.body,
        ctaLabel: form.ctaLabel,
        desktopAssetId,
        altText: form.altText,
        destinationUrl: form.destinationUrl || null,
        slotKey: form.slotKey,
        position: Number(form.position),
        presentationTheme: form.presentationTheme,
        status: form.status,
        startsAt: isoDate(form.startsAt),
        endsAt: isoDate(form.endsAt),
        ...(editingId ? { version: form.version } : {}),
      };
      const response = await fetch(
        editingId
          ? `/api/studio/partner-messages/${encodeURIComponent(editingId)}`
          : "/api/studio/partner-messages",
        {
          method: editingId ? "PATCH" : "POST",
          headers: {
            "content-type": "application/json",
            ...(editingId ? {} : { "idempotency-key": createKey }),
          },
          body: JSON.stringify(requestBody),
        },
      );
      const payload = (await response.json()) as {
        message?: OwnerMessage;
        error?: string;
        messageText?: string;
      };
      if (!response.ok) {
        const problem = payload as unknown as { message?: string };
        throw new Error(problem.message ?? "The partner message could not be saved.");
      }
      setForm((current) => ({
        ...current,
        desktopAssetId: desktopAssetId ?? "",
        assetUrl,
        version: payload.message?.version ?? current.version,
      }));
      if (!editingId && payload.message?.id) setEditingId(payload.message.id);
      setFile(null);
      setPublicationConfirmed(false);
      setNotice(
        "Partner message saved. Its lifecycle, placement and artwork are now controlled here.",
      );
      try {
        await loadMessages();
      } catch {
        setError(
          "Your change was saved, but the list could not refresh. Use Refresh messages to reload it.",
        );
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The partner message could not be saved.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function setLifecycle(message: OwnerMessage, status: OwnerMessage["status"]) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/studio/partner-messages/${encodeURIComponent(message.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ version: message.version, status }),
        },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "The lifecycle change failed.");
      await loadMessages();
      if (editingId === message.id) {
        setEditingId("");
        setForm(emptyForm());
        setFile(null);
        setCreateKey(crypto.randomUUID());
      }
      setNotice(`${message.internalName} is now ${status.replaceAll("_", " ")}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The lifecycle change failed.");
    } finally {
      setWorking(false);
    }
  }

  async function deleteMessage(message: OwnerMessage) {
    if (!window.confirm(`Remove “${message.internalName}” from the Operations Room and homepage?`))
      return;
    setWorking(true);
    setError("");
    try {
      const response = await fetch(
        `/api/studio/partner-messages/${encodeURIComponent(message.id)}`,
        {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ version: message.version }),
        },
      );
      if (!response.ok) {
        const payload = (await response.json()) as { message?: string };
        throw new Error(payload.message ?? "The partner message could not be deleted.");
      }
      await loadMessages();
      if (editingId === message.id) startNew();
      setNotice("Partner message removed from display. Its audit record remains recoverable.");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The partner message could not be deleted.",
      );
    } finally {
      setWorking(false);
    }
  }

  const preview: PublicPartnerMessage = {
    id: editingId || "partner_preview",
    version: form.version,
    slotKey: form.slotKey,
    disclosureLabel: form.disclosureLabel,
    partnerName: form.partnerName || "Partner name",
    headline: form.headline || "A focused message belongs here.",
    body: form.body || "Use structured copy and owned artwork for a clear, professional placement.",
    ctaLabel: form.ctaLabel,
    presentationTheme: form.presentationTheme,
    assetUrl: selectedFilePreview || form.assetUrl || null,
    altText: form.altText,
    clickUrl: null,
  };

  return (
    <main className="partnerStudioShell">
      <aside className="partnerStudioRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/branding/tngo-white.png" alt="TNGO" />
          <span>STUDIO</span>
        </Link>
        <nav aria-label="Operations Room navigation">
          <Link href="/studio">Control room</Link>
          <Link className="current" href="/studio/partners">
            Partner messages
          </Link>
          <Link href="/studio/prerolls">Pre-rolls</Link>
          <Link href="/studio/intake">Media intake</Link>
          <Link href="/studio/enquiries">Brand enquiries</Link>
          <Link href="/">Viewer experience</Link>
        </nav>
        <div className="partnerStudioBoundary">
          <b>FIRST-PARTY ONLY</b>
          <span>
            No ad-network code, remote creative, arbitrary HTML, script or tracking pixel.
          </span>
        </div>
      </aside>

      <div className="partnerStudioMain">
        <header className="partnerStudioHeader">
          <div>
            <p>OPERATIONS ROOM · NATIVE PLACEMENTS</p>
            <h1>Partner messages</h1>
          </div>
          <div>
            <Link href="/">View homepage</Link>
            <button type="button" disabled={loading || working} onClick={() => void refresh()}>
              Refresh messages
            </button>
            <button type="button" disabled={working} onClick={startNew}>
              New message
            </button>
          </div>
        </header>

        {error && (
          <div className="partnerStudioAlert error" role="alert">
            {error}
          </div>
        )}
        {notice && (
          <div className="partnerStudioAlert success" role="status">
            {notice}
          </div>
        )}

        <section className="partnerStudioMetrics" aria-label="Partner-message overview">
          <article>
            <span>Managed records</span>
            <strong>{loading ? "—" : messages.length}</strong>
          </article>
          <article>
            <span>Live or scheduled</span>
            <strong>{loading ? "—" : totals.live}</strong>
          </article>
          <article>
            <span>First-party impressions</span>
            <strong>{loading ? "—" : totals.impressions}</strong>
          </article>
          <article>
            <span>First-party clicks</span>
            <strong>{loading ? "—" : totals.clicks}</strong>
          </article>
        </section>

        <section className="partnerStudioWorkspace">
          <form className="partnerStudioPanel partnerMessageForm" onSubmit={saveMessage}>
            <fieldset className="partnerDraftFields" disabled={working}>
              <div className="partnerStudioPanelHead">
                <div>
                  <p>STRUCTURED MESSAGE</p>
                  <h2>{editingId ? "Edit placement" : "Create placement"}</h2>
                </div>
                <span>{editingId ? `Version ${form.version}` : "Draft first"}</span>
              </div>

              <div className="partnerFieldPair">
                <label>
                  Internal name
                  <input
                    value={form.internalName}
                    onChange={(event) => editForm({ ...form, internalName: event.target.value })}
                    maxLength={120}
                    required
                  />
                </label>
                <label>
                  Partner name
                  <input
                    value={form.partnerName}
                    onChange={(event) => editForm({ ...form, partnerName: event.target.value })}
                    maxLength={100}
                    required
                  />
                </label>
              </div>
              <div className="partnerFieldPair three">
                <label>
                  Disclosure
                  <select
                    value={form.disclosureLabel}
                    onChange={(event) =>
                      editForm({
                        ...form,
                        disclosureLabel: event.target.value as MessageForm["disclosureLabel"],
                      })
                    }
                  >
                    <option value="partner_message">Partner message</option>
                    <option value="presented_by">Presented by</option>
                    <option value="tngo_house_message">TNGO house message</option>
                  </select>
                </label>
                <label>
                  Placement
                  <select
                    value={form.slotKey}
                    onChange={(event) =>
                      editForm({ ...form, slotKey: event.target.value as MessageForm["slotKey"] })
                    }
                  >
                    {Object.entries(slotLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Theme
                  <select
                    value={form.presentationTheme}
                    onChange={(event) =>
                      editForm({
                        ...form,
                        presentationTheme: event.target.value as MessageForm["presentationTheme"],
                      })
                    }
                  >
                    <option value="signal">Signal</option>
                    <option value="field">Field</option>
                    <option value="studio">Studio</option>
                  </select>
                </label>
              </div>
              <label>
                Headline
                <input
                  value={form.headline}
                  onChange={(event) => editForm({ ...form, headline: event.target.value })}
                  maxLength={140}
                  required
                />
              </label>
              <label>
                Supporting copy
                <textarea
                  value={form.body}
                  onChange={(event) => editForm({ ...form, body: event.target.value })}
                  maxLength={320}
                  rows={3}
                />
              </label>
              <div className="partnerFieldPair">
                <label>
                  CTA text
                  <input
                    value={form.ctaLabel}
                    onChange={(event) => editForm({ ...form, ctaLabel: event.target.value })}
                    maxLength={60}
                  />
                </label>
                <label>
                  HTTPS or TNGO path
                  <input
                    value={form.destinationUrl}
                    onChange={(event) => editForm({ ...form, destinationUrl: event.target.value })}
                    placeholder="https://partner.example or /#section"
                  />
                </label>
              </div>

              <label className="partnerArtworkDrop">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  onChange={(event) => {
                    setFile(event.target.files?.[0] ?? null);
                    setPublicationConfirmed(false);
                  }}
                />
                <b>
                  {file?.name ||
                    (form.desktopAssetId ? "Replace owned artwork" : "Add owned banner artwork")}
                </b>
                <span>
                  PNG · JPEG · WEBP · 8 MiB maximum · stored in private TNGO media storage
                </span>
              </label>
              <label>
                Artwork alternative text
                <input
                  value={form.altText}
                  onChange={(event) => editForm({ ...form, altText: event.target.value })}
                  maxLength={240}
                  required={Boolean(file || form.desktopAssetId)}
                />
              </label>

              <div className="partnerFieldPair three">
                <label>
                  Status
                  <select
                    value={form.status}
                    onChange={(event) =>
                      editForm({ ...form, status: event.target.value as MessageForm["status"] })
                    }
                  >
                    <option value="draft">Draft</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
                <label>
                  Order
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step={1}
                    value={form.position}
                    onChange={(event) =>
                      editForm({ ...form, position: Number(event.target.value) })
                    }
                  />
                </label>
                <span className="partnerFormRule">
                  Lowest order appears first. Only the first eligible message fills each slot.
                </span>
              </div>
              <div className="partnerFieldPair">
                <label>
                  Starts
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(event) => editForm({ ...form, startsAt: event.target.value })}
                  />
                </label>
                <label>
                  Ends
                  <input
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(event) => editForm({ ...form, endsAt: event.target.value })}
                  />
                </label>
              </div>
              {(form.status === "active" || form.status === "scheduled") && (
                <label className="partnerPublicationReview">
                  <input
                    type="checkbox"
                    checked={publicationConfirmed}
                    onChange={(event) => setPublicationConfirmed(event.target.checked)}
                  />
                  <span>
                    I have reviewed this exact copy, artwork, destination and disclosure, and
                    confirm the rights to publish it.
                  </span>
                </label>
              )}
              <button
                className="partnerSave"
                type="submit"
                disabled={
                  working ||
                  ((form.status === "active" || form.status === "scheduled") &&
                    !publicationConfirmed)
                }
              >
                {working
                  ? "Saving…"
                  : editingId
                    ? "Save audited change"
                    : "Create controlled message"}
              </button>
            </fieldset>
          </form>

          <div className="partnerStudioSide">
            <section className="partnerStudioPanel partnerPreviewPanel">
              <div className="partnerStudioPanelHead">
                <div>
                  <p>PRODUCTION RENDERER</p>
                  <h2>Placement preview</h2>
                </div>
                <span>{slotLabels[form.slotKey]}</span>
              </div>
              <PartnerMessageCreative message={preview} />
              {file && (
                <p className="partnerPreviewNote">
                  New artwork is security-checked and appears after the record is saved.
                </p>
              )}
            </section>

            <section className="partnerStudioPanel partnerPolicyPanel">
              <div className="partnerStudioPanelHead">
                <div>
                  <p>OWNED DELIVERY</p>
                  <h2>Hard boundaries</h2>
                </div>
              </div>
              {[
                "Fixed homepage slots",
                "Owned image bytes",
                "Structured copy only",
                "Visible disclosure",
                "Schedule and pause controls",
                "Append-only audit evidence",
              ].map((item) => (
                <div key={item}>
                  <span>{item}</span>
                  <b>ENFORCED</b>
                </div>
              ))}
            </section>
          </div>
        </section>

        <section className="partnerStudioPanel partnerRegistry">
          <div className="partnerStudioPanelHead">
            <div>
              <p>D1 SOURCE OF TRUTH</p>
              <h2>Managed placements</h2>
            </div>
            <span>
              {messages.length} records · {totals.drafts} drafts
            </span>
          </div>
          {messages.length ? (
            <div className="partnerRegistryGrid">
              {messages.map((message) => (
                <article key={message.id}>
                  <div className="partnerRegistryTop">
                    <span>{slotLabels[message.slotKey]}</span>
                    <i className={message.status}>{message.status}</i>
                  </div>
                  <h3>{message.internalName}</h3>
                  <p>
                    {message.partnerName} · order {message.position} · version {message.version}
                  </p>
                  <div className="partnerRegistryNumbers">
                    <span>
                      <b>{message.impressions}</b> impressions
                    </span>
                    <span>
                      <b>{message.clicks}</b> clicks
                    </span>
                  </div>
                  <div className="partnerRegistryActions">
                    <button type="button" onClick={() => editMessage(message)} disabled={working}>
                      Edit
                    </button>
                    {message.status === "active" ? (
                      <button
                        type="button"
                        onClick={() => void setLifecycle(message, "paused")}
                        disabled={working}
                      >
                        Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          editMessage({ ...message, status: "active" });
                          setNotice(
                            "Review this placement and confirm its publication rights before activating it.",
                          );
                        }}
                        disabled={working}
                      >
                        Review &amp; activate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void setLifecycle(message, "archived")}
                      disabled={working}
                    >
                      Archive
                    </button>
                    <button
                      className="danger"
                      type="button"
                      onClick={() => void deleteMessage(message)}
                      disabled={working}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="partnerRegistryEmpty">
              No managed messages yet. Create the first structured placement above.
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function dateTimeInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function isoDate(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}
