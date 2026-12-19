"use client";
import type { ReactNode } from "react";
import "./executive-dashboard.css";

export function MetricStrip({
  metrics,
}: {
  metrics: { label: string; value: string | number | null; detail: string }[];
}) {
  return (
    <section className="execMetrics" aria-label="Key metrics">
      {metrics.map((metric) => (
        <article key={metric.label}>
          <span>{metric.label}</span>
          <strong>{metric.value ?? "—"}</strong>
          <small>{metric.detail}</small>
        </article>
      ))}
    </section>
  );
}
export function ReportEmpty({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="execEmpty">
      <svg width="72" height="48" viewBox="0 0 72 48" fill="none" aria-hidden="true">
        <rect x="7" y="7" width="58" height="34" rx="5" stroke="currentColor" />
        <path
          d="M16 31h8m6-8h8m6-8h12M16 15h8m6 16h8m6-8h12"
          stroke="currentColor"
          strokeWidth="3"
        />
      </svg>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function MixReport({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; count: number }[];
}) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <section className="execPanel">
      <h2>{title}</h2>
      {total ? (
        <ul className="execMix">
          {rows.map((row) => {
            const percent = (row.count / total) * 100;
            return (
              <li key={row.label}>
                <div>
                  <span>{row.label}</span>
                  <strong>
                    {row.count.toLocaleString()} · {percent.toFixed(1)}%
                  </strong>
                </div>
                <svg
                  viewBox="0 0 400 12"
                  width="400"
                  height="12"
                  role="img"
                  aria-label={`${row.label}: ${row.count}, ${percent.toFixed(1)} percent`}
                >
                  <rect width="400" height="12" rx="6" fill="#eaedea" />
                  <rect width={percent * 4} height="12" rx="6" fill="#333333" />
                </svg>
              </li>
            );
          })}
        </ul>
      ) : (
        <ReportEmpty title="No activity recorded">
          Counts and percentages will appear when activity is recorded.
        </ReportEmpty>
      )}
    </section>
  );
}
