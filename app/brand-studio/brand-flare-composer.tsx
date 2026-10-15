"use client";

import { FormEvent, useEffect, useState } from "react";

type PrivateFlare = { id: string; body: string; alt: string; reviewState: "draft" | "hold" | "live" };

export function BrandFlareComposer({ channelSlug, canPost, canApprove = false }: { channelSlug: string; canPost: boolean; canApprove?: boolean }) {
  const [body, setBody] = useState("");
  const [alt, setAlt] = useState("");
  const [rights, setRights] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [privateFlares, setPrivateFlares] = useState<PrivateFlare[]>([]);

  useEffect(() => {
    if (!canPost && !canApprove) return;
    let active = true;
    void fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/flares`, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => response.ok ? response.json() as Promise<{ items?: PrivateFlare[] }> : { items: [] })
      .then((payload) => { if (active) setPrivateFlares(payload.items ?? []); })
      .catch(() => { if (active) setPrivateFlares([]); });
    return () => { active = false; };
  }, [channelSlug, canPost, canApprove, message]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canPost) return;
    const form = new FormData(event.currentTarget);
    if (rights) form.set("rightsConfirmed", "on");
    setWorking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/flares`, { method: "POST", body: form });
      const payload = await response.json().catch(() => null) as { message?: string; error?: { message?: string } } | null;
      if (!response.ok) throw new Error(payload?.error?.message || payload?.message || "The Flare could not be posted.");
      setBody("");
      setAlt("");
      setRights(false);
      setMessage("This Flare stays private until it is approved.");
      event.currentTarget.reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The Flare could not be posted.");
    } finally {
      setWorking(false);
    }
  }

  async function review(id: string, action: "approve" | "hold") {
    setWorking(true);
    setError("");
    try {
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/flares/${encodeURIComponent(id)}/review`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ action }),
      });
      const payload = await response.json().catch(() => null) as { message?: string; error?: { message?: string } } | null;
      if (!response.ok) throw new Error(payload?.error?.message || payload?.message || "The Flare could not be reviewed.");
      setMessage(action === "approve" ? "The Flare is approved for the public shelf." : "The Flare is on hold and stays private.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The Flare could not be reviewed.");
    } finally {
      setWorking(false);
    }
  }

  if (!canPost && !canApprove) return null;
  return (
    <form className="bsPanel" onSubmit={(event) => void submit(event)}>
      <div className="bsPanelHead"><div><p>FLARES</p><h2>Post a 4:5 photo.</h2></div></div>
      <p>Flares are 4:5 photos, at least 1080×1350. A new Flare stays private until it is approved. Hit, Miss, Bunker and Flip are the words members see. Reply stays on the brand card.</p>
      <label>Message<textarea name="body" value={body} onChange={(event) => setBody(event.target.value)} maxLength={500} required rows={3} /></label>
      <label>Photo description<input name="alt" value={alt} onChange={(event) => setAlt(event.target.value)} maxLength={200} required /></label>
      <label>Photo<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
      <label><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} /><span>This channel has the rights to post this photo.</span></label>
      {canPost && <button type="submit" disabled={working || !rights || !body.trim() || !alt.trim()}>{working ? "Saving…" : "Submit Flare"}</button>}
      {privateFlares.length > 0 && <ul>
        {privateFlares.map((flare) => <li key={flare.id}>
          <span>{flare.reviewState === "live" ? "Approved" : flare.reviewState === "hold" ? "Hold" : "Draft"} · {flare.body}</span>
          {canApprove && flare.reviewState !== "live" && <button type="button" disabled={working} onClick={() => void review(flare.id, "approve")}>Approve</button>}
          {canApprove && flare.reviewState !== "hold" && <button type="button" disabled={working} onClick={() => void review(flare.id, "hold")}>Hold</button>}
        </li>)}
      </ul>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
