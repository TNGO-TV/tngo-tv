"use client";
import { useEffect, useState } from "react";
import type { BrandFeedFlare } from "../../lib/domain/social";
import { ICONS, Icon } from "./social-chrome";
import { useOpenJoin } from "../visitor-navigation";
import { socialResponseError } from "./access-prompts";

type Counts = { hit: number; miss: number; flip: number; bunker: number };
/** Channel reactions retain the existing visitor cookie, membership and origin policy. */
export function BrandActions({ flare }: { flare: BrandFeedFlare }) {
  const openJoin = useOpenJoin();
  const [counts, setCounts] = useState<Counts | null>(null),
    [mine, setMine] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const endpoint = `/api/v1/channels/${encodeURIComponent(flare.channel.slug)}/flares`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint + "?id=" + encodeURIComponent(flare.id), {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Counts could not be loaded.");
        const data = (await response.json()) as { items: Array<{ id: string; counts: Counts }> };
        if (!controller.signal.aborted)
          setCounts(data.items.find((item) => item.id === flare.id)?.counts ?? null);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError((e as Error).message);
      });
    return () => controller.abort();
  }, [endpoint, flare.id]);
  async function react(kind: keyof Counts) {
    if (openJoin) {
      openJoin();
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}/${encodeURIComponent(flare.id)}/reactions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind }),
      });
      const data = (await response.json()) as {
        counts: Counts;
        mine: string[];
        error?: string;
        message?: string;
      };
      if (!response.ok)
        throw socialResponseError(
          response,
          data.error ?? data.message,
          "Reaction could not be saved.",
        );
      setCounts(data.counts);
      setMine(data.mine);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="sx-actions" role="group" aria-label="Channel Flare actions">
        {(["hit", "miss", "flip", "bunker"] as const).map((kind) => (
          <button
            type="button"
            className="sx-act"
            key={kind}
            disabled={busy || !counts}
            aria-label={
              kind === "hit"
                ? "Hit"
                : kind === "miss"
                  ? "Miss"
                  : kind === "flip"
                    ? "Flip"
                    : "Save to Bunker"
            }
            aria-pressed={mine.includes(kind)}
            onClick={() => void react(kind)}
          >
            <Icon size={20}>{ICONS[kind === "bunker" ? "save" : kind]}</Icon>
            <span>{counts?.[kind] ?? "—"}</span>
          </button>
        ))}
        <button
          type="button"
          className="sx-act"
          aria-label="Share Flare"
          onClick={async () => {
            try {
              const url = new URL("/social?flare=" + encodeURIComponent(flare.id), location.origin)
                .href;
              if (navigator.share)
                await navigator.share({ title: flare.channel.name, text: flare.caption, url });
              else {
                await navigator.clipboard.writeText(url);
                setNotice("Link copied");
              }
            } catch (e) {
              if ((e as Error).name !== "AbortError")
                setError("Sharing is unavailable. Try again.");
            }
          }}
        >
          <Icon size={20}>{ICONS.send}</Icon>
        </button>
      </div>
      {error && (
        <p className="sx-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="sx-quiet" role="status">
          {notice}
        </p>
      )}
    </>
  );
}
