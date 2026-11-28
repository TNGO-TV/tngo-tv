"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SEARCH_TABS, type SearchTab, type SearchResult } from "../../lib/domain/search";
import { hasCustomerSession } from "../../lib/client/customer-session";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import layouts from "../figma-layouts/data/search.json";

const frames = layouts as unknown as RouteLayouts;
const PROMPT = "Films, courses, news…";
/** The frame's search box (the layer holding the "Films, courses, news…" prompt) on each device. */
const boxes = Object.fromEntries(
  (["phone", "desktop", "tv"] as const).map((device) => {
    const nodes = frames[device].nodes;
    const prompt = nodes.find((node) => node.text === PROMPT);
    return [device, prompt?.parent ?? undefined];
  }),
);

/** Search (frames 228:225 family): the frame's box is the live search field; tabs and results
 * fill the frame's open space below it. */
export function SearchApp() {
  const [engaged, setEngaged] = useState(false);
  const [query, setQuery] = useState(""),
    [tab, setTab] = useState<SearchTab>("all"),
    [items, setItems] = useState<SearchResult[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!engaged) return;
    const controller = new AbortController(),
      timer = setTimeout(async () => {
        if (!hasCustomerSession()) {
          setItems([]);
          setError("Sign in");
          return;
        }
        setLoading(true);
        setError("");
        try {
          const response = await fetch(
            "/api/search?q=" + encodeURIComponent(query) + "&tab=" + tab,
            { signal: controller.signal, cache: "no-store" },
          );
          if (!response.ok) throw new Error(response.status === 401 ? "Sign in" : "Retry");
          const data = (await response.json()) as { items: SearchResult[] };
          if (!controller.signal.aborted) setItems(data.items);
        } catch (e) {
          if (!controller.signal.aborted) {
            setItems([]);
            setError((e as Error).message);
          }
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [engaged, query, tab, retry]);
  const bindings = bindDevices(frames, (tree, set, device) => {
    // Only the phone description wraps onto a second line in the approved frame.
    const description = tree.byId.get("228:230");
    if (description?.text)
      set(description, {
        element: <span className="figmaSearchDescription">{description.text}</span>,
      });
    const box = boxes[device] ? tree.byId.get(boxes[device]!) : undefined;
    set(box, {
      covered: false,
      element: (
        <input
          className="figmaSearchField"
          type="search"
          onFocus={() => setEngaged(true)}
          maxLength={100}
          value={query}
          aria-label="Search TNGO"
          onChange={(e) => {
            setQuery(e.target.value);
            setItems([]);
          }}
          data-tv-focus=""
        />
      ),
    });
    if (query)
      set(
        tree.descendants(tree.root).find((node) => node.text === PROMPT),
        { text: "" },
      );
  });
  const results = (
    <div className="figmaSearchResults">
      <nav className="searchTabs" aria-label="Search results">
        {SEARCH_TABS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => {
              setTab(value);
              setItems([]);
            }}
            data-tv-focus=""
          >
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </nav>
      {loading && <progress aria-label="Search" />}
      {error && (
        <p role="alert">
          {error === "Sign in" ? (
            <Link href="/sign-in?return_to=%2Fsearch" data-tv-focus="">
              Sign in to search
            </Link>
          ) : (
            <button onClick={() => setRetry((value) => value + 1)} data-tv-focus="">
              Retry
            </button>
          )}
        </p>
      )}
      <div className="searchResults" aria-live="polite">
        {items.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="searchResult"
            data-kind={item.kind}
            data-tv-focus=""
          >
            {item.image && (
              <img
                src={item.image}
                srcSet={`${item.image} 1x`}
                alt=""
                loading="lazy"
                width="160"
                height="90"
              />
            )}
            <span>
              <strong>{item.title}</strong>
              <small>{item.kind[0].toUpperCase() + item.kind.slice(1)}</small>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
  return (
    <FigmaLayoutView
      layouts={frames}
      bindings={bindings}
      overlay={
        engaged
          ? { nodes: boxes, element: results, label: "Search results", place: "below" }
          : undefined
      }
    />
  );
}
