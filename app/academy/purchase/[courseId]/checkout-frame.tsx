"use client";
import { useState } from "react";
import Link from "next/link";
import type { PublishedAcademyCourseDetail } from "../../../../lib/server/academy-public";
import { formatCoursePrice } from "../../_ui/media";
import { CourseCover, courseFacts } from "../../_ui/course-card";
import { EmbeddedPayment, money, type Order } from "./payment";

/** Paid course checkout: the course, the order summary (filled in once Stripe prices the
 * order) and the embedded Stripe Payment Element. */
export function CheckoutFrame({ course }: { course: PublishedAcademyCourseDetail }) {
  const [order, setOrder] = useState<Order | null>(null);
  const reviews = course.reviews ?? [];
  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null;
  const facts = courseFacts(course);
  const rows: Array<[string, string]> = [
    ["Product", order?.name ?? course.title],
    ["Subtotal", order ? money(order.subtotal, order.currency) : "—"],
    ["Tax", order ? money(order.tax, order.currency) : "—"],
    ["Total", order ? money(order.amount, order.currency) : "—"],
  ];
  return (
    <main id="main-content" className="tv-surface">
      <section className="tv-section">
        <div className="tv-container">
          <nav aria-label="Breadcrumb">
            <ol className="tv-crumbs">
              <li>
                <Link href="/academy">Academy</Link>
              </li>
              <li>
                <Link href={`/academy/courses/${encodeURIComponent(course.slug)}`}>
                  {course.title}
                </Link>
              </li>
              <li>
                <span aria-current="page">Checkout</span>
              </li>
            </ol>
          </nav>
          <h1 className="tv-h1">Checkout</h1>
          <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div className="grid content-start gap-6">
              <Link
                href={`/academy/courses/${encodeURIComponent(course.slug)}`}
                className="grid border border-tv-line bg-tv-panel hover:border-tv-lime sm:grid-cols-[240px_minmax(0,1fr)]"
                aria-label={course.title}
              >
                <CourseCover src={course.coverUrl} />
                <div className="grid content-start gap-2 p-5">
                  <span className="tv-mono text-[11px] font-semibold uppercase tracking-wider text-tv-lime">
                    {course.academyChannelName}
                  </span>
                  <strong className="text-lg text-white">{course.title}</strong>
                  {course.instructorName ? (
                    <span className="text-xs text-tv-muted">{course.instructorName}</span>
                  ) : null}
                  {facts ? (
                    <span className="tv-mono text-[11px] text-tv-muted">{facts}</span>
                  ) : null}
                  {average !== null ? (
                    <span className="tv-mono text-[11px] text-tv-muted">
                      {average.toFixed(1)} / 5 ({reviews.length})
                    </span>
                  ) : null}
                  {formatCoursePrice(course) ? (
                    <strong className="tv-mono text-sm text-white">
                      {formatCoursePrice(course)}
                    </strong>
                  ) : null}
                </div>
              </Link>
              <section className="tv-panel" aria-labelledby="order-summary">
                <h2 id="order-summary" className="tv-eyebrow">
                  Order summary
                </h2>
                <dl className="mt-4 grid gap-3">
                  {rows.map(([term, value]) => (
                    <div
                      key={term}
                      className={
                        "flex justify-between gap-4 text-sm" +
                        (term === "Total"
                          ? " border-t border-tv-line pt-3 font-bold text-white"
                          : "")
                      }
                    >
                      <dt className="text-tv-muted">{term}</dt>
                      <dd className="text-white">{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
            <EmbeddedPayment courseId={course.id} onOrder={setOrder} />
          </div>
        </div>
      </section>
    </main>
  );
}
