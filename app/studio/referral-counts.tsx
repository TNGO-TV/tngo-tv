"use client";
import { useState, useEffect } from "react";
import type { ReferralCount } from "../../lib/server/outbound-referrals";

export function ReferralCounts() {
  const [rows, setRows] = useState<ReferralCount[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/studio/referrals", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        return (await response.json()) as ReferralCount[];
      })
      .then(setRows)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  return (
    <section className="studioPanel" id="referrals" aria-labelledby="referral-heading">
      <div className="studioPanelHead">
        <h2 id="referral-heading">Outbound referrals</h2>
        <a href="/api/studio/referrals?format=csv" download>
          Export CSV
        </a>
      </div>
      {failed ? (
        <p role="alert">Referral counts are unavailable.</p>
      ) : rows === null ? (
        <p>Loading referral counts…</p>
      ) : !rows.length ? (
        <p>No referral destinations yet.</p>
      ) : (
        <div
          style={{ overflowX: "auto" }}
          role="region"
          aria-labelledby="referral-heading"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                {[
                  "Entity",
                  "Category",
                  "Website",
                  "Registration",
                  "Directions",
                  "Total clicks",
                ].map((label) => (
                  <th scope="col" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.category + row.entity_id}>
                  <th scope="row">{row.entity_name}</th>
                  <td>{row.category}</td>
                  <td>{row.website_clicks}</td>
                  <td>{row.registration_clicks}</td>
                  <td>{row.directions_clicks}</td>
                  <td>{row.total_clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
