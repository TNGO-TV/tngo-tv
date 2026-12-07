"use client";

import { useEffect, useState } from "react";
import "./content-tools.css";

/**
 * Marks a short video as a trailer or teaser. Free viewers can always play trailers, without
 * using their daily allowance of full films. It saves on its own, apart from the video settings.
 */
export function FreePreviewToggle({
  channelSlug,
  mediaId,
  canEdit,
}: {
  channelSlug: string;
  mediaId: string;
  canEdit: boolean;
}) {
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/official-media/${encodeURIComponent(mediaId)}/free-preview`;
  const [state, setState] = useState<{ freePreview: boolean; eligible: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: abort.signal })
      .then(async (response) => (response.ok ? setState(await response.json()) : null))
      .catch(() => undefined);
    return () => abort.abort();
  }, [endpoint]);
  if (!state) return null;
  async function change(freePreview: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ freePreview }),
      });
      const payload = (await response.json()) as {
        freePreview?: boolean;
        eligible?: boolean;
        message?: string;
      };
      if (!response.ok || typeof payload.freePreview !== "boolean")
        throw new Error(payload.message || "The trailer setting could not be saved.");
      setState({ freePreview: payload.freePreview, eligible: Boolean(payload.eligible) });
      setMessage(payload.freePreview ? "Marked as a trailer." : "No longer a trailer.");
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : "The trailer setting could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <label className="bsVideoCategorySelection">
        <input
          type="checkbox"
          checked={state.freePreview}
          disabled={!canEdit || busy || (!state.eligible && !state.freePreview)}
          onChange={(event) => void change(event.target.checked)}
        />
        Trailer or teaser: free for everyone
      </label>
      {!state.eligible && !state.freePreview && (
        <p>Trailers and teasers must be processed and three minutes or shorter.</p>
      )}
      {message && <p role="status">{message}</p>}
    </>
  );
}
