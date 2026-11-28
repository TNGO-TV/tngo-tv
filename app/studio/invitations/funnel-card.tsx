"use client";
import { useEffect, useState } from "react";
import { funnelEvents } from "../../../lib/domain/funnel";
export function FunnelCard() {
  const [counts, setCounts] = useState<Record<string, number> | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/studio/funnel", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error("Counts unavailable.");
        setCounts(((await response.json()) as { counts: Record<string, number> }).counts);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, []);
  return (
    <section aria-label="Invitation funnel">
      <h2>Invitation funnel</h2>
      {error && <p role="status">{error}</p>}
      <div className="invitationList">
        {funnelEvents.map((event) => (
          <article key={event}>
            <strong>{event.replaceAll("_", " ")}</strong>
            <span>{counts?.[event] ?? "—"}</span>
          </article>
        ))}
      </div>
    </section>
  );
}
