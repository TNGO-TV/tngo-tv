"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LinkRows } from "../ui/photo-page";
import { SEARCH_TABS, type SearchTab, type SearchResult } from "../../lib/domain/search";

const PROMPT = "Films, brands, news, events…";

const BROWSE = [
  {
    title: "Films",
    body: "Watch the latest from brands and creators.",
    href: "/watch",
    cta: "Open Watch",
  },
  { title: "Brands", body: "Every official channel on TNGO.", href: "/brands", cta: "See brands" },
  {
    title: "News",
    body: "Launches, matches and industry stories.",
    href: "/news",
    cta: "Read news",
  },
  {
    title: "Calendar",
    body: "Matches and events for 2027.",
    href: "/calendar",
    cta: "Find an event",
  },
] as const;

function initialQueryParam(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("q")?.trim() ?? "";
}

export function SearchApp() {
  const initialQuery = initialQueryParam();
  const [engaged, setEngaged] = useState(Boolean(initialQuery));
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>("all");
  const [items, setItems] = useState<SearchResult[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!engaged) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/search?q=" + encodeURIComponent(query) + "&tab=" + tab, {
          signal: controller.signal,
          cache: "no-store",
        });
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

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <section className="tv-container py-10 lg:py-14">
        <header className="pb-8">
          <h1 className="mt-3 text-4xl font-bold leading-[1.08] text-white sm:text-5xl">Search</h1>

          <div className="mt-6 max-w-2xl">
            <input
              className="sr-input"
              type="search"
              placeholder={PROMPT}
              onFocus={() => setEngaged(true)}
              maxLength={100}
              value={query}
              aria-label="Search TNGO"
              onChange={(e) => {
                setEngaged(true);
                setQuery(e.target.value);
                setItems([]);
              }}
              data-tv-focus=""
            />
          </div>

          <nav className="sr-tabs mt-5" aria-label="Search results">
            {SEARCH_TABS.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                className={tab === value ? "sr-tab sr-tab-active" : "sr-tab"}
                onClick={() => {
                  setEngaged(true);
                  setTab(value);
                  setItems([]);
                }}
                data-tv-focus=""
              >
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </nav>
        </header>

        <div className="mt-8">
          {loading ? (
            <div className="sr-status" role="status">
              <progress aria-label="Search" className="sr-progress" />
              <span>Searching TNGO…</span>
            </div>
          ) : null}

          {error ? (
            <div className="sr-alert" role="alert">
              {error === "Sign in" ? (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-tv-muted">
                    Sign in with your TNGO account to search films, courses, brands, and news.
                  </p>
                  <Link
                    href="/sign-in?return_to=%2Fsearch"
                    className="tv-btn-lime"
                    data-tv-focus=""
                  >
                    Sign in to search
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-tv-muted">Search is temporarily unavailable.</p>
                  <button
                    type="button"
                    className="tv-btn-lime"
                    onClick={() => setRetry((value) => value + 1)}
                    data-tv-focus=""
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          ) : null}

          <div className="sr-results" aria-live="polite">
            {items.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="sr-result-card group"
                data-kind={item.kind}
                data-tv-focus=""
              >
                <div className="aspect-video w-full overflow-hidden bg-tv-ink">
                  {item.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={item.image}
                      srcSet={`${item.image} 1x`}
                      alt=""
                      loading="lazy"
                      width={160}
                      height={90}
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col gap-2 pt-4">
                  <span className="text-sm font-semibold text-tv-muted">{item.kind}</span>
                  <h2 className="text-base font-bold leading-snug text-white group-hover:underline">
                    {item.title}
                  </h2>
                </div>
              </Link>
            ))}
          </div>

          {!loading && !error && items.length === 0 ? (
            <>
              {query.trim() && engaged ? (
                <p className="sr-none">{`No matching results for “${query.trim()}”.`}</p>
              ) : null}
              <h2 className="sr-browse">Or start here</h2>
              <LinkRows rows={BROWSE} />
            </>
          ) : null}
        </div>
      </section>
    </main>
  );
}
