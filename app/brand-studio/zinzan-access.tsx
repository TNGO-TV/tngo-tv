"use client";
import { useState } from "react";
import "./studio-tools.css";

/** TNGO owner only: the one switch that gives a brand the Zin.Zan tab. */
export function ZinZanAccess({
  slug,
  initialEnabled,
  changed,
}: {
  slug: string;
  initialEnabled: boolean;
  changed: (enabled: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function change(value: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(slug)}/zinzan`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ enabled: value }),
        },
      );
      if (!response.ok) throw new Error("The Zin.Zan setting could not be saved.");
      setEnabled(value);
      changed(value);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Zin.Zan access">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(event) => void change(event.target.checked)}
        />{" "}
        Zin.Zan
      </label>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
