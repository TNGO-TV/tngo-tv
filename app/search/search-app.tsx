"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SEARCH_TABS, type SearchTab, type SearchResult } from "../../lib/domain/search";
import { hasCustomerSession } from "../../lib/client/customer-session";

const PROMPT = "Films, courses, news…";

export function SearchApp() {
  const [engaged, setEngaged] = useState(false);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<SearchTab>("all");
  const [items, setItems] = useState<SearchResult[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!engaged) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (!hasCustomerSession()) {
        setItems([]);
        setError("Sign in");
        return;
      }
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
    <main id="main-content" className="tngo-search-r1">
      <section className="sr-container py-10 lg:py-14">
        <header className="border-b border-[#262A30] pb-8">
          <div className="sr-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
            <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
            <span>TNGO CATALOGUE SEARCH</span>
          </div>
          <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
            Search
          </h1>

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
                  <p className="text-sm text-[#D1D5DB]">
                    Sign in with your TNGO account to search films, courses, brands, and news.
                  </p>
                  <Link
                    href="/sign-in?return_to=%2Fsearch"
                    className="sr-btn-lime"
                    data-tv-focus=""
                  >
                    Sign in to search
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-sm text-[#D1D5DB]">Search is temporarily unavailable.</p>
                  <button
                    type="button"
                    className="sr-btn-lime"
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
                <div className="aspect-video w-full overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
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
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <span className="sr-mono text-[10px] font-semibold uppercase tracking-wider text-[#C8E600]">
                    {item.kind}
                  </span>
                  <h2 className="text-base font-bold leading-snug text-white group-hover:text-[#C8E600]">
                    {item.title}
                  </h2>
                </div>
              </Link>
            ))}
          </div>

          {engaged && !loading && !error && items.length === 0 ? (
            <div className="mt-4 border border-[#262A30] bg-[#141619] p-8 text-center text-sm text-[#9CA3AF]">
              {query.trim()
                ? `No matching results for “${query.trim()}”.`
                : "Type a keyword to search films, courses, brands, and news."}
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
