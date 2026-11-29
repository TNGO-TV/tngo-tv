"use client";
import { type ReactNode, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { bindDevices } from "../figma-layouts/bind";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layout from "../figma-layouts/data/brand-studio.json";

type Channel = { slug: string; name: string; founding: boolean };
type Overview = {
  name: string;
  description: string;
  path: string | null;
  followers: number;
  media: {
    id: string;
    title: string;
    status: "approved" | "changes_requested" | "awaiting_review" | "live" | "removed";
  }[];
};
const statusLabels = {
  approved: "Approved",
  changes_requested: "Changes requested",
  awaiting_review: "Awaiting review",
  live: "Published",
  removed: "Removed",
};
const frames = layout as unknown as RouteLayouts;

export function FoundingOverview({
  channels,
  children,
}: {
  channels: Channel[];
  children: ReactNode;
}) {
  const params = useSearchParams();
  const requested = params.get("channel") ?? channels.find((item) => item.founding)?.slug;
  const channel = channels.find((item) => item.slug === requested);
  if (channel && !channel.founding) return children;
  return channel ? (
    <ChannelOverview key={channel.slug} channel={channel} channels={channels} />
  ) : (
    <main role="alert">
      This channel is unavailable. <a href="/brand-studio">Open your workspace</a>
    </main>
  );
}

function ChannelOverview({ channel, channels }: { channel: Channel; channels: Channel[] }) {
  const [data, setData] = useState<Overview | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    void fetch(`/api/brand-studio/channels/${encodeURIComponent(channel.slug)}/overview`, {
      signal: abort.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Overview unavailable");
        const overview = (await response.json()) as Overview;
        if (!abort.signal.aborted) setData(overview);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [channel.slug]);
  if (error)
    return (
      <main role="alert">
        Channel Studio could not load this channel. <a href="">Retry</a>
      </main>
    );
  if (!data) return <main role="status">Opening Channel Studio…</main>;
  const media = data.media.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const bindings = bindDevices(frames, (tree, set) => {
    const selector = tree.section("Your channel")!;
    const [picker, search] = tree.find(selector, "Input");
    set(picker, {
      element: (
        <form method="get" action="/brand-studio">
          <select
            name="channel"
            aria-label="Channel"
            defaultValue={channel.slug}
            onChange={(e) => e.currentTarget.form?.requestSubmit()}
          >
            {channels.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </form>
      ),
    });
    set(search, {
      element: (
        <input
          aria-label="Search workspace"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      ),
    });
    const open = tree.find(selector, "Button")[0];
    set(open, data.path ? { href: data.path, label: "View brand page" } : {});
    set(tree.textIn(open), { text: data.path ? "View brand page" : "Page unavailable" });
    const identity = tree.section("Public identity")!;
    const [name, description, count] = tree.find(identity, "Input");
    set(name, { element: <span>{data.name}</span> });
    set(description, { element: <span>{data.description}</span> });
    set(tree.textNamed(identity, "Official website"), { text: "Followers" });
    set(count, { element: <span>{data.followers}</span> });
    set(tree.textIn(tree.find(identity, "Button")[0]), { text: "Read only" });
    const library = tree.section("Channel library")!;
    tree.find(library, "Tile").forEach((tile, index) => {
      const item = media[index];
      if (!item) return;
      const title = { text: item.title, cmsText: true };
      set(tree.textNamed(tile, "Title"), title);
      set(tree.textNamed(tile, "Meta"), { text: statusLabels[item.status], cmsText: true });
    });
    const table = tree.section("Data table")!;
    const [header, row] = tree.children(table);
    set(header, { text: "Title · Review status" });
    if (media.length) {
      const label = tree.textIn(row)!;
      set(table, {
        list: [
          {
            key: "heading",
            template: header.id,
            bindings: { [header.id]: { text: "Title · Review status" } },
          },
          ...media.map((item) => ({
            key: item.id,
            template: row.id,
            bindings: {
              [label.id]: { text: item.title + " · " + statusLabels[item.status], cmsText: true },
              [row.id]: { label: item.title + " · " + statusLabels[item.status] },
            },
          })),
        ],
      });
    }
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
