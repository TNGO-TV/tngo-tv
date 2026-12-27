"use client";
import { useEffect, useState } from "react";
import "./executive-dashboard.css";
import { readChannelDashboardReport } from "./channel-dashboard-data";
import { MetricStrip, MixReport, ReportEmpty } from "./executive-dashboard";
type Day = { day: string; member: number; free: number; watchMinutes: number; follows: number };
type Report = {
  content: { label: string; count: number }[];
  current: Day[];
  previous: Day[];
  storeClicks: null;
  zinzanClicks: null;
};
const sum = (rows: Day[], key: keyof Omit<Day, "day">) => rows.reduce((n, row) => n + row[key], 0);
function delta(current: number, previous: number) {
  if (previous === 0)
    return current === 0 ? "No change from prior period" : "No prior activity to compare";
  return `${current >= previous ? "+" : ""}${(((current - previous) / previous) * 100).toFixed(1)}% vs prior period`;
}
function Velocity({
  title,
  rows,
  value,
  unit,
}: {
  title: string;
  rows: Day[];
  value: (row: Day) => number;
  unit: string;
}) {
  const max = Math.max(0, ...rows.map(value));
  const points = rows
    .map(
      (row, i) =>
        `${24 + (i * 552) / Math.max(1, rows.length - 1)},${150 - (value(row) / (max || 1)) * 120}`,
    )
    .join(" ");
  return (
    <section className="execPanel">
      <h2>{title}</h2>
      {max ? (
        <>
          <svg
            className="execVelocity"
            width="600"
            height="180"
            viewBox="0 0 600 180"
            role="img"
            aria-label={`${title}, ${rows[0].day} to ${rows.at(-1)?.day}. Daily values in the table below.`}
          >
            <path d="M24 30H576M24 90H576M24 150H576" stroke="#e2e4e2" fill="none" />
            <polyline
              points={points}
              stroke="#333333"
              strokeWidth="3"
              fill="none"
              strokeLinejoin="round"
            />
          </svg>
          <div className="execAxis">
            <span>{rows[0].day}</span>
            <span>{rows.at(-1)?.day}</span>
          </div>
          <details>
            <summary>Daily {unit}</summary>
            <table>
              <thead>
                <tr>
                  <th scope="col">Date (UTC)</th>
                  <th scope="col">{unit}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.day}>
                    <th scope="row">{row.day}</th>
                    <td>{value(row).toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <ReportEmpty title="No activity in this period">
          Your daily {unit.toLowerCase()} will appear here as activity is recorded.
        </ReportEmpty>
      )}
    </section>
  );
}
export function ChannelDashboardReport({
  slug,
  media,
  totals,
  libraryStatus,
  canEdit,
  openUpload,
  openFlare,
}: {
  slug: string;
  media: { status: string }[] | null;
  totals?: {
    total: number;
    publishedFlares: number;
    clearedMedia: number;
    otherItems: number;
  } | null;
  libraryStatus?: "loading" | "ready" | "partial" | "unavailable";
  canEdit: boolean;
  openUpload: () => void;
  openFlare: () => void;
}) {
  const [days, setDays] = useState(30);
  const key = `${slug}:${days}`;
  const [result, setResult] = useState<{ key: string; report: Report | null } | null>(null);
  useEffect(() => {
    if (!slug) return;
    const controller = new AbortController();
    void readChannelDashboardReport(slug, days)
      .then((report) => {
        if (!controller.signal.aborted) setResult({ key, report });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, report: null });
      });
    return () => controller.abort();
  }, [slug, days, key]);
  const report = result?.key === key ? result.report : null;
  const detail = result?.key !== key ? "Loading…" : "Reporting unavailable";
  const current = report?.current ?? [],
    previous = report?.previous ?? [];
  const member = sum(current, "member"),
    free = sum(current, "free"),
    views = member + free;
  const priorViews = sum(previous, "member") + sum(previous, "free");
  const reviewRows = totals
    ? [
        { label: "Published Flares", count: totals.publishedFlares },
        { label: "Cleared media", count: totals.clearedMedia },
        { label: "Other library items", count: totals.otherItems },
      ]
    : media
      ? [
          {
            label: "Published Flares",
            count: media.filter((item) => item.status === "live").length,
          },
          {
            label: "Cleared media",
            count: media.filter((item) => item.status === "approved").length,
          },
          {
            label: "Other library items",
            count: media.filter((item) => !["live", "approved"].includes(item.status)).length,
          },
        ]
      : null;
  const confirmedEmpty =
    (libraryStatus ? libraryStatus === "ready" : true) &&
    (totals ? totals.total === 0 : media?.length === 0);
  return (
    <>
      <div className="execHeader">
        <label className="execPeriod">
          Reporting period
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>
        </label>
        <div className="execActions">
          <button type="button" disabled={!canEdit} onClick={openUpload}>
            + Upload Video
          </button>
          <button type="button" disabled={!canEdit} onClick={openFlare}>
            + New Flare
          </button>
        </div>
      </div>
      <MetricStrip
        metrics={[
          {
            label: "Video views",
            value: report ? views : null,
            detail: report ? delta(views, priorViews) : detail,
          },
          {
            label: "Watch minutes",
            value: report
              ? sum(current, "watchMinutes").toLocaleString(undefined, { maximumFractionDigits: 1 })
              : null,
            detail: report
              ? delta(sum(current, "watchMinutes"), sum(previous, "watchMinutes"))
              : detail,
          },
          {
            label: "Member views",
            value: report ? member : null,
            detail: report ? delta(member, sum(previous, "member")) : detail,
          },
          {
            label: "Free viewer views",
            value: report ? free : null,
            detail: report ? delta(free, sum(previous, "free")) : detail,
          },
          {
            label: "New follows retained",
            value: report ? sum(current, "follows") : null,
            detail: report ? delta(sum(current, "follows"), sum(previous, "follows")) : detail,
          },
        ]}
      />
      <p>
        Last {days} days, including today (UTC). Watch minutes are credited to the session start
        date. Follows count members who still follow; they are not attributed conversions.
      </p>
      {report ? (
        <div className="execReports">
          <Velocity
            title="View velocity"
            rows={current}
            value={(row) => row.member + row.free}
            unit="Views"
          />
          <Velocity
            title="Watch-time velocity"
            rows={current}
            value={(row) => row.watchMinutes}
            unit="Minutes"
          />
          <MixReport
            title="Audience mix"
            rows={[
              { label: "Verified members", count: member },
              { label: "Free viewers", count: free },
            ]}
          />
          <section className="execPanel">
            <h2>Audience &amp; conversions</h2>
            <p>
              {views.toLocaleString()} video views · {sum(current, "follows").toLocaleString()} new
              follows retained.
            </p>
            <p>Store clicks: unavailable · Zin.Zan clicks: unavailable.</p>
            <p>
              Views and follows are separate measures. Click tracking and viewer-to-follower
              attribution are not available, so no conversion rate is reported.
            </p>
          </section>
        </div>
      ) : (
        <section className="execPanel">
          <h2>Channel reporting</h2>
          <p role="status">{detail}</p>
        </section>
      )}
      {report && <MixReport title="Content mix" rows={report.content} />}
      {reviewRows && <MixReport title="Library review mix" rows={reviewRows} />}
      {confirmedEmpty && (
        <section className="execPanel">
          <ReportEmpty
            title="Your library starts here"
            action={
              <button type="button" disabled={!canEdit} onClick={openUpload}>
                Upload your first video
              </button>
            }
          >
            Upload a film or Story to start building your channel.
          </ReportEmpty>
        </section>
      )}
    </>
  );
}
