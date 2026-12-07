"use client";
import { useEffect, useState } from "react";
import "./content-tools.css";

type Totals = {
  days: number;
  member: number;
  free: number;
  trailers: { member: number; free: number };
};
const PERIODS = [7, 30, 90, 365] as const;

/** Channel views, with verified paid members and free viewers always on separate lines. */
export function ChannelViewTotals({ slug }: { slug: string }) {
  const [days, setDays] = useState<number>(30);
  const [result, setResult] = useState<{ key: string; totals: Totals | null }>({
    key: "",
    totals: null,
  });
  const key = `${slug}:${days}`;
  useEffect(() => {
    let active = true;
    void fetch(`/api/brand-studio/channels/${encodeURIComponent(slug)}/view-totals?days=${days}`, {
      cache: "no-store",
    })
      .then(async (response) => (response.ok ? ((await response.json()) as Totals) : null))
      .catch(() => null)
      .then((totals) => {
        if (active) setResult({ key, totals });
      });
    return () => {
      active = false;
    };
  }, [slug, days, key]);
  const totals = result.key === key ? result.totals : null;
  const loading = result.key !== key;
  return (
    <section aria-label="Views">
      <label>
        Period{" "}
        <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
          {PERIODS.map((period) => (
            <option key={period} value={period}>
              Last {period} days
            </option>
          ))}
        </select>
      </label>
      {loading ? (
        <p>Loading views…</p>
      ) : !totals ? (
        <p>Views could not be loaded.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Audience</th>
              <th scope="col">Views</th>
              <th scope="col">Of which trailers</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Verified members</th>
              <td>{totals.member}</td>
              <td>{totals.trailers.member}</td>
            </tr>
            <tr>
              <th scope="row">Free viewers</th>
              <td>{totals.free}</td>
              <td>{totals.trailers.free}</td>
            </tr>
          </tbody>
        </table>
      )}
      <p>
        A view is one person starting a video on one day. Free viewers watch at up to 720p with a
        short TNGO pre-roll; verified members watch in full quality with no ads.
      </p>
    </section>
  );
}
