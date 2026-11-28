"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import layouts from "../../figma-layouts/data/watch--short-form.json";

const frames = layouts as unknown as RouteLayouts;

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

export function ShortFormDiscovery({ channel }: { channel?: string }) {
  const { visible, story, step, retry, loading, error, nextCursor } = useStoryDiscovery(channel);
  // The approved Stories frame: Channel filters, the tile shows the current Story (opening its
  // page), Story details names it, and Previous / Next step through the published Stories.
  const bindings = bindDevices(frames, (tree, set) => {
    bindFooter(tree, set);
    const section = tree.sections("Stories").find((node) => tree.find(node, "Tile").length);
    if (!section) return;
    set(tree.find(section, "Input")[0], {
      input: { name: "channel", label: "Channel", value: channel, action: "/watch/short-form" },
    });
    const tile = tree.find(section, "Tile")[0];
    if (tile && story) {
      set(tile, { href: `/watch/films/${encodeURIComponent(story.id)}`, label: story.title });
      set(tree.find(tile, "Media")[0], { image: { src: story.thumbnailPath!, alt: "" } });
      set(tree.textNamed(tile, "Title"), { text: story.title });
      set(tree.textNamed(tile, "Meta"), { text: story.channelName });
    }
    const details = tree.section("Story details");
    if (details) {
      set(tree.textNamed(details, "Story title"), {
        text: story
          ? `${story.title}. ${story.channelName}.`
          : error || (loading ? "Loading Stories…" : "No Stories are published yet."),
        grow: true,
      });
      for (const button of tree.find(details, "Button")) {
        const label = tree.textIn(button)?.text;
        if (error && label === "Next") {
          set(button, { onClick: retry, label: "Retry" });
          set(tree.textIn(button), { text: "Retry" });
          continue;
        }
        if (label === "Previous")
          set(button, {
            onClick: () => void step(-1),
            disabled: visible.length < 2 || loading,
            label: "Previous Story",
          });
        if (label === "Next")
          set(button, {
            onClick: () => void step(1),
            disabled: (visible.length < 2 && !nextCursor) || loading,
            label: "Next Story",
          });
      }
    }
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
