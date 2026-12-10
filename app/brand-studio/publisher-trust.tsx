"use client";
import { useState } from "react";

export function PublisherTrust({
  slug,
  initialTrusted,
}: {
  slug: string;
  initialTrusted: boolean;
}) {
  const [trusted, setTrusted] = useState(initialTrusted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(value: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/brand-studio/channels/${encodeURIComponent(slug)}/trust`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ trusted: value }),
      });
      if (!response.ok) throw new Error("Trust setting could not be saved.");
      setTrusted(value);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <label>
        <input
          type="checkbox"
          checked={trusted}
          disabled={busy}
          onChange={(event) => void change(event.target.checked)}
        />{" "}
        Trusted publisher — skip manual release review for this channel
      </label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
