"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PageHead } from "../../ui/page-head";
import { Tile } from "../watch-ui";

type ShortFormItem = {
  id: string;
  title: string;
  description: string;
  channelSlug: string;
  channelName: string;
  watchPagePath: string;
  artworkPath: string | null;
  thumbnailPath?: string;
  durationMs: number;
};
type DiscoveryPage = { items: ShortFormItem[]; nextCursor: string | null };

/** Published Stories, page by page, and the current position in them. */
function useStoryDiscovery(channel?: string) {
  const [items, setItems] = useState<ShortFormItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const active = useRef<AbortController | null>(null);

  const fetchPage = useCallback(
    async (cursor: string | null, controller: AbortController) => {
      const query = new URLSearchParams();
      if (channel) query.set("channel", channel);
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`/api/v1/short-form-videos${query.size ? `?${query}` : ""}`, {
        signal: controller.signal,
        cache: "no-store",
      });
      // Read failed responses to the end so the connection is released.
      if (!response.ok) {
        await response.text().catch(() => "");
        throw new Error("Videos could not load.");
      }
      const result = (await response.json()) as DiscoveryPage;
      if (
        !Array.isArray(result.items) ||
        !(result.nextCursor === null || typeof result.nextCursor === "string")
      )
        throw new Error("Videos could not load.");
      return result;
    },
    [channel],
  );

  function applyPage(result: DiscoveryPage, cursor: string | null) {
    setItems((previous) => {
      const merged = new Map((cursor ? previous : []).map((item) => [item.id, item]));
      result.items.forEach((item) => merged.set(item.id, item));
      return [...merged.values()];
    });
    setNextCursor(result.nextCursor);
    setLoaded(true);
    setError("");
  }

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    void fetchPage(null, controller)
      .then((result) => {
        if (!controller.signal.aborted) applyPage(result, null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Videos could not load.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchPage, attempt]);

  async function loadMore() {
    if (!nextCursor || loading) return;
    const controller = new AbortController();
    active.current?.abort();
    active.current = controller;
    setLoading(true);
    setError("");
    try {
      const result = await fetchPage(nextCursor, controller);
      if (!controller.signal.aborted) applyPage(result, nextCursor);
    } catch {
      if (!controller.signal.aborted) setError("Videos could not load.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => () => active.current?.abort(), []);

  const visible = items.filter((item) => item.thumbnailPath);
  const [index, setIndex] = useState(0);
  const at = visible.length ? Math.min(index, visible.length - 1) : 0;
  const story = visible[at];
  async function step(direction: 1 | -1) {
    if (direction > 0 && at >= visible.length - 1 && nextCursor) {
      await loadMore();
      setIndex(at + 1);
      return;
    }
    if (visible.length) setIndex((at + direction + visible.length) % visible.length);
  }
  function retry() {
    if (loaded && nextCursor) void loadMore();
    else {
      setLoading(true);
      setError("");
      setAttempt((value) => value + 1);
    }
  }
  return { visible, at, story, step, retry, loading, error, nextCursor };
}

/** Stories, one at a time: a channel filter, the current Story (opening its page), and Previous /
 * Next through the published Stories. */
export function ShortFormDiscovery({ channel }: { channel?: string }) {
  const { visible, story, step, retry, loading, error, nextCursor } = useStoryDiscovery(channel);
  return (
    <div className="tv-surface">
      <PageHead
        crumbs={[{ label: "Watch", href: "/watch" }, { label: "Stories" }]}
        title="Stories"
        lede="Short vertical films from the brands and creators on TNGO."
      >
        <form className="wxFilter" action="/watch/short-form" method="get" role="search">
          <label className="tv-field">
            <span>Channel</span>
            <input className="tv-input" name="channel" defaultValue={channel} />
          </label>
          <button type="submit" className="tv-btn-ghost">
            Show
          </button>
        </form>
      </PageHead>
      <main className="wxMain wxStories tv-container">
        {story ? (
          <div className="wxStoryCard">
            <Tile
              item={{
                id: story.id,
                title: story.title,
                channelName: story.channelName,
                href: `/watch/films/${encodeURIComponent(story.id)}`,
                image: story.thumbnailPath!,
                kind: "story",
              }}
              priority
            />
          </div>
        ) : (
          <p className="tv-empty" role="status">
            {error || (loading ? "Loading Stories…" : "No Stories are published yet.")}
          </p>
        )}
        <div className="tv-actions">
          <button
            type="button"
            className="tv-btn-ghost"
            aria-label="Previous Story"
            disabled={visible.length < 2 || loading}
            onClick={() => void step(-1)}
          >
            Previous
          </button>
          {error ? (
            <button type="button" className="tv-btn-lime" onClick={retry}>
              Retry
            </button>
          ) : (
            <button
              type="button"
              className="tv-btn-lime"
              aria-label="Next Story"
              disabled={(visible.length < 2 && !nextCursor) || loading}
              onClick={() => void step(1)}
            >
              Next
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
