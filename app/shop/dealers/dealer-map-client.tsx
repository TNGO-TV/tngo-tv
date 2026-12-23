"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  googleMapsDirectionsUrl,
  projectUsPoint,
  type FflDealerRecord,
} from "../../../lib/domain/ffl-directory";
import { US_MAP_HEIGHT, US_MAP_WIDTH, US_STATE_SHAPES } from "../../../lib/domain/us-state-shapes";
import { US_STATE_JOURNEYS, getStateJourney } from "../../../lib/domain/shop-state-journey";
import "./dealer-map.css";

const SELECTED_FFL_KEY = "tngo_selected_ffl";

export function DealerMapClient({
  initialDealers,
  initialTotalActive,
}: {
  initialDealers: FflDealerRecord[];
  initialTotalActive: number;
}) {
  const [dealers, setDealers] = useState<FflDealerRecord[]>(initialDealers);
  const [totalActive, setTotalActive] = useState<number>(initialTotalActive);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [onFileOnly, setOnFileOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeLicense, setActiveLicense] = useState<string>(
    initialDealers[0]?.licenseNumber ?? "",
  );
  const [chosenDealer, setChosenDealer] = useState<FflDealerRecord | null>(null);

  const dealerPins = useMemo(
    () =>
      dealers.map((d) => ({
        dealer: d,
        ...projectUsPoint(d.latitude, d.longitude, d.state, d.licenseNumber),
      })),
    [dealers],
  );

  const selectedStateJourney = stateFilter ? getStateJourney(stateFilter) : null;

  async function runSearch(overrides?: { q?: string; state?: string; onFile?: boolean }) {
    const q = overrides?.q ?? query;
    const st = overrides?.state ?? stateFilter;
    const onFile = overrides?.onFile ?? onFileOnly;

    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (st) params.set("state", st);
      if (onFile) params.set("onFile", "1");
      params.set("limit", "50");

      const res = await fetch(`/api/shop/dealers?${params.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as {
          dealers: FflDealerRecord[];
          totalActive: number;
        };
        setDealers(data.dealers ?? []);
        setTotalActive(data.totalActive ?? 0);
        setActiveLicense(data.dealers?.[0]?.licenseNumber ?? "");
      }
    } finally {
      setLoading(false);
    }
  }

  function selectDealerForCheckout(dealer: FflDealerRecord) {
    setChosenDealer(dealer);
    setActiveLicense(dealer.licenseNumber);
    try {
      window.localStorage.setItem(SELECTED_FFL_KEY, JSON.stringify(dealer));
    } catch {
      // Ignore storage quota / private-mode restrictions
    }
  }

  function openDirections(dealer: FflDealerRecord) {
    const url = googleMapsDirectionsUrl(dealer);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <main id="main-content" className="dm-page">
      <header className="dm-hero">
        <div className="tv-container">
          <h1 className="dm-h1">Find a licensed dealer</h1>
          <p className="dm-lede">
            Firearms bought online are shipped to a licensed dealer (FFL), who completes the
            transfer with you. Search by ZIP code, city, state or shop name.
          </p>

          <form
            className="dm-searchBar"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <input
              type="search"
              className="dm-input"
              placeholder="ZIP code, city or dealer name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search FFL dealers by ZIP code, city, or name"
            />
            <select
              className="dm-select"
              value={stateFilter}
              aria-label="Filter FFL dealers by state"
              onChange={(e) => {
                const next = e.target.value;
                setStateFilter(next);
                void runSearch({ state: next });
              }}
            >
              <option value="">All states</option>
              {US_STATE_JOURNEYS.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.name} ({st.code})
                </option>
              ))}
            </select>
            <label className="dm-checkLabel">
              <input
                type="checkbox"
                checked={onFileOnly}
                onChange={(e) => {
                  const next = e.target.checked;
                  setOnFileOnly(next);
                  void runSearch({ onFile: next });
                }}
              />
              License on file
            </label>
            <button type="submit" className="dm-searchBtn" disabled={loading}>
              {loading ? "Searching…" : "Search"}
            </button>
          </form>
        </div>
      </header>

      <section className="dm-body" aria-label="Interactive FFL dealer map and list">
        <div className="tv-container">
          <div className="dm-grid">
            {/* INTERACTIVE US VECTOR + PIN MAP */}
            <div className="dm-mapCard">
              <div className="dm-mapHead">
                <p className="dm-mapTitle">Choose a state</p>
                <span className="dm-mapCount">
                  {totalActive > 0
                    ? `${dealers.length} shown of ${totalActive.toLocaleString()} dealers`
                    : null}
                </span>
              </div>
              <div className="dm-mapCanvas">
                <svg
                  viewBox={`0 0 ${US_MAP_WIDTH} ${US_MAP_HEIGHT}`}
                  className="dm-svg"
                  role="img"
                  aria-label="Interactive US FFL dealer locator map"
                >
                  {US_STATE_SHAPES.map((st) => {
                    const selected = stateFilter === st.code;
                    return (
                      <g
                        key={st.code}
                        className="dm-state"
                        data-selected={selected ? "true" : undefined}
                        onClick={() => {
                          const next = selected ? "" : st.code;
                          setStateFilter(next);
                          void runSearch({ state: next });
                        }}
                      >
                        <path d={st.path} />
                      </g>
                    );
                  })}

                  {US_STATE_SHAPES.map((st) =>
                    st.label ? (
                      <text
                        key={st.code}
                        className="dm-stateLabel"
                        data-selected={stateFilter === st.code ? "true" : undefined}
                        x={st.label[0]}
                        y={st.label[1] + 5}
                        textAnchor="middle"
                      >
                        {st.code}
                      </text>
                    ) : null,
                  )}

                  {/* Plotted FFL dealer pins */}
                  {dealerPins.map(({ dealer, x, y }) => {
                    const isSelected = activeLicense === dealer.licenseNumber;
                    return (
                      <g
                        key={dealer.licenseNumber}
                        className="dm-pin"
                        onClick={() => setActiveLicense(dealer.licenseNumber)}
                      >
                        <circle
                          cx={x}
                          cy={y}
                          r={isSelected ? 7 : 5}
                          fill={isSelected || dealer.preferred ? "#C6D92C" : "#FFFFFF"}
                          stroke="#111315"
                          strokeWidth="1.5"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              <div className="dm-stateBanner">
                <p className="dm-stateBannerText">
                  {selectedStateJourney ? (
                    <>
                      <strong>
                        {selectedStateJourney.name} · {selectedStateJourney.pickupBadge}:
                      </strong>{" "}
                      {selectedStateJourney.pickupDetail}
                    </>
                  ) : (
                    <>Choose a state to see its dealers and how pickup works there.</>
                  )}
                </p>
                <Link href="/shop/ffl-guide" className="dm-guideLink">
                  How buying works
                </Link>
              </div>
            </div>

            {/* DEALER RESULTS LIST */}
            <div className="dm-listCol">
              {chosenDealer ? (
                <div className="dm-selectedBanner" role="status">
                  <div>
                    <p className="dm-selectedTitle">
                      Your dealer: {chosenDealer.dbaName || chosenDealer.businessName}
                    </p>
                    <p className="dm-selectedSub">
                      {chosenDealer.city}, {chosenDealer.state} {chosenDealer.zip} · Saved for
                      checkout
                    </p>
                  </div>
                  <Link href="/shop" className="dm-btnDark inline-flex items-center no-underline">
                    Back to the store
                  </Link>
                </div>
              ) : null}

              {dealers.length > 0 ? (
                dealers.map((dealer) => {
                  const isActive = activeLicense === dealer.licenseNumber;
                  const isChosen = chosenDealer?.licenseNumber === dealer.licenseNumber;
                  return (
                    <article
                      key={dealer.licenseNumber}
                      className="dm-dealerCard"
                      data-active={isActive ? "true" : "false"}
                      onClick={() => setActiveLicense(dealer.licenseNumber)}
                    >
                      <div className="dm-dealerTop">
                        <div>
                          <h2 className="dm-dealerName">{dealer.dbaName || dealer.businessName}</h2>
                          {dealer.dbaName && dealer.dbaName !== dealer.businessName ? (
                            <p className="dm-dealerDba">{dealer.businessName}</p>
                          ) : null}
                        </div>
                        <div className="dm-badges">
                          {dealer.preferred ? (
                            <span className="dm-badgeLime">Preferred</span>
                          ) : null}
                          {dealer.fflOnFile ? (
                            <span className="dm-badgeLime">License on file</span>
                          ) : (
                            <span className="dm-badgeNeutral">Type {dealer.licenseType}</span>
                          )}
                        </div>
                      </div>

                      <p className="dm-dealerAddr">
                        {dealer.street ? `${dealer.street}, ` : ""}
                        {dealer.city}, {dealer.state} {dealer.zip}
                        {dealer.phone ? ` · ${dealer.phone}` : ""}
                      </p>

                      <div className="dm-dealerActions">
                        <button
                          type="button"
                          className="dm-btnDark"
                          onClick={(e) => {
                            e.stopPropagation();
                            selectDealerForCheckout(dealer);
                          }}
                        >
                          {isChosen ? "Selected" : "Use this dealer"}
                        </button>
                        <button
                          type="button"
                          className="dm-btnOutline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDirections(dealer);
                          }}
                        >
                          Directions
                        </button>
                      </div>
                    </article>
                  );
                })
              ) : (
                <div className="dm-emptyBox">
                  <h2 className="dm-emptyTitle">
                    {totalActive === 0 ? "Find a dealer in your state" : "No dealers match"}
                  </h2>
                  <p className="dm-emptyCopy">
                    {totalActive === 0
                      ? "Select your state to review pickup requirements. Contact your local dealer to confirm transfer fees and hours."
                      : "Clear the state, or try a ZIP code or nearby city."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    {stateFilter || query || onFileOnly ? (
                      <button
                        type="button"
                        className="dm-btnDark"
                        onClick={() => {
                          setQuery("");
                          setStateFilter("");
                          setOnFileOnly(false);
                          void runSearch({ q: "", state: "", onFile: false });
                        }}
                      >
                        Clear filters
                      </button>
                    ) : null}
                    <Link
                      href="/shop/ffl-guide"
                      className="dm-btnOutline inline-flex items-center no-underline"
                    >
                      How buying works
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
