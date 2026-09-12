"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type CheckoutStatusPayload = {
  order: { id: string; status: string };
  course: { id: string; title: string; slug: string };
  hasAccess: boolean;
};

const terminalWithoutAccess = new Set(["expired", "failed", "refunded", "disputed"]);

export function AcademyCheckoutStatus({ orderId, learnerName }: { orderId: string; learnerName: string }) {
  const [payload, setPayload] = useState<CheckoutStatusPayload | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/academy/checkout/${encodeURIComponent(orderId)}`, {
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const result = await response.json().catch(() => null) as
        | (CheckoutStatusPayload & { message?: string })
        | null;
      if (!response.ok || !result?.order || !result.course) {
        throw new Error(result?.message || "The test checkout status is unavailable.");
      }
      setPayload(result);
      setError("");
      return result;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The test checkout status is unavailable.");
      return null;
    }
  }, [orderId]);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      const result = await load();
      if (cancelled) return;
      attempts += 1;
      const finished = Boolean(result?.hasAccess) || Boolean(result && terminalWithoutAccess.has(result.order.status));
      if (!finished && attempts < 20) timer = setTimeout(() => void poll(), 2_000);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const state = checkoutState(payload);
  return (
    <section className="academyCheckoutHero">
      <div className="academyCheckoutCard">
        <p className="eyebrow red">STRIPE TEST MODE</p>
        <span className="academyCheckoutMode">NO REAL CHARGE</span>
        <h1>{state.title}</h1>
        <p>{state.copy}</p>
        <dl>
          <div><dt>Account</dt><dd>{learnerName}</dd></div>
          <div><dt>Course</dt><dd>{payload?.course.title ?? "Checking course…"}</dd></div>
          <div><dt>Status</dt><dd>{payload?.order.status.replaceAll("_", " ") ?? "verifying"}</dd></div>
        </dl>
        {error && <div className="academyEnrollmentMessage" role="alert">{error}</div>}
        <div className="academyCheckoutActions">
          {payload?.hasAccess ? (
            <Link className="academyJoinButton" href={`/academy/learn/${encodeURIComponent(payload.course.id)}`}>Open course</Link>
          ) : (
            <button className="academyJoinButton" type="button" onClick={() => void load()}>Check again</button>
          )}
          <Link href="/academy/library">Open learner library</Link>
          {payload?.course.slug && <Link href={`/academy/courses/${encodeURIComponent(payload.course.slug)}`}>Return to course</Link>}
        </div>
        <small>Reaching this page never grants access. TNGO waits for a verified Stripe test webhook.</small>
      </div>
    </section>
  );
}

function checkoutState(payload: CheckoutStatusPayload | null) {
  if (!payload) return { title: "Verifying test checkout.", copy: "TNGO is checking the signed payment event. This can take a few seconds." };
  if (payload.hasAccess) return { title: "Test payment verified.", copy: "Your test entitlement is active and the course is ready in your learner library." };
  if (payload.order.status === "refunded") return { title: "Test payment refunded.", copy: "This test entitlement is no longer active. No real money moved." };
  if (payload.order.status === "disputed") return { title: "Test access is on hold.", copy: "A test dispute is being reviewed. No real money moved." };
  if (payload.order.status === "failed" || payload.order.status === "expired") return { title: "Test checkout did not complete.", copy: "You can return to the course and start a new test checkout. No real charge was made." };
  if (payload.order.status === "paid") return { title: "Payment verified. Class unavailable.", copy: "Your test payment is recorded, but class access is currently unavailable. Return to the class for its current availability or check again shortly." };
  return { title: "Payment confirmation pending.", copy: "Stripe has returned you to TNGO. Access appears only after the verified test webhook is processed." };
}
