"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type EnrollmentActionProps = {
  accessModel: string;
  courseId: string;
  signInHref: string;
  signedIn: boolean;
  testCheckoutAvailable: boolean;
  hasAccess?: boolean;
};

type ApiMessage = {
  error?: string;
  message?: string;
};

export function AcademyEnrollmentAction({
  accessModel,
  courseId,
  signInHref,
  signedIn,
  testCheckoutAvailable,
  hasAccess = false,
}: EnrollmentActionProps) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const checkoutRetryKey = useRef("");

  if (signedIn && hasAccess) {
    return <div className="academyEnrollment">
      <Link className="academyJoinButton" href={`/academy/learn/${encodeURIComponent(courseId)}`}>Continue learning</Link>
      <Link className="academyEnrollmentSecondary" href="/academy/library">Open learner library</Link>
    </div>;
  }

  if (accessModel !== "free") {
    const invitation = accessModel === "invitation";
    if (!invitation && !signedIn && testCheckoutAvailable) {
      return (
        <div className="academyEnrollment">
          <a className="academyJoinButton" href={signInHref} target="_top">Sign in for test checkout</a>
          <Link className="academyEnrollmentSecondary" href="/academy/library">Open learner library</Link>
          <p>Stripe test mode only. No real charge can be made.</p>
        </div>
      );
    }
    if (!invitation && testCheckoutAvailable) {
      const checkout = async () => {
        setWorking(true);
        setMessage("");
        checkoutRetryKey.current ||= `academy-checkout-${crypto.randomUUID()}`;
        try {
          const response = await fetch(
            `/api/academy/courses/${encodeURIComponent(courseId)}/checkout`,
            {
              method: "POST",
              cache: "no-store",
              headers: {
                accept: "application/json",
                "idempotency-key": checkoutRetryKey.current,
              },
            },
          );
          const result = await response.json().catch(() => null) as
            | (ApiMessage & { redirectUrl?: string | null; statusUrl?: string })
            | null;
          if (!response.ok) {
            if (result?.error === "ACADEMY_CHECKOUT_ACCESS_EXISTS") {
              router.push(`/academy/learn/${encodeURIComponent(courseId)}`);
              router.refresh();
              return;
            }
            throw new Error(result?.message || "Test checkout could not be opened.");
          }
          if (!result?.redirectUrl && result?.statusUrl?.startsWith("/academy/checkout/")) {
            window.location.assign(result.statusUrl);
            return;
          }
          if (!result?.redirectUrl) throw new Error("Test checkout could not be opened.");
          const destination = new URL(result.redirectUrl);
          if (destination.origin !== "https://checkout.stripe.com" || destination.username || destination.password) {
            throw new Error("Stripe returned an invalid test checkout address.");
          }
          window.location.assign(destination.href);
        } catch (reason) {
          setMessage(reason instanceof Error ? reason.message : "Test checkout could not be opened.");
          setWorking(false);
        }
      };
      return (
        <div className="academyEnrollment">
          <button className="academyJoinButton" type="button" disabled={working} onClick={() => void checkout()}>
            {working ? "Opening secure test checkout…" : "Open test checkout"}
          </button>
          <Link className="academyEnrollmentSecondary" href="/academy/library">Check my existing access</Link>
          <p>TEST MODE · Stripe-hosted checkout · no real charge.</p>
          {message && <div className="academyEnrollmentMessage" role="alert">{message}</div>}
        </div>
      );
    }
    return (
      <div className="academyEnrollment academyEnrollmentUnavailable">
        <button type="button" disabled>
          {invitation ? "Invitation access unavailable" : "Test checkout not activated"}
        </button>
        <p>
          {invitation
            ? "Invitation enrollment is not available in this release."
            : "This paid course is not accepting Stripe test checkouts yet. No real payment is available."}
        </p>
        <Link href="/academy/library">Check my existing access</Link>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="academyEnrollment">
        <Link className="academyJoinButton" href={signInHref}>Sign in to join free</Link>
        <Link className="academyEnrollmentSecondary" href="/academy/library">Open learner library</Link>
        <p>Free enrollment and progress are tied to your signed-in account.</p>
      </div>
    );
  }

  const join = async () => {
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/academy/courses/${encodeURIComponent(courseId)}/enroll`,
        {
          method: "POST",
          cache: "no-store",
          headers: { accept: "application/json" },
        },
      );
      const result = await response.json().catch(() => null) as ApiMessage | null;
      if (!response.ok) {
        throw new Error(result?.message || "The course could not be joined.");
      }
      router.push(`/academy/learn/${encodeURIComponent(courseId)}`);
      router.refresh();
    } catch (reason) {
      setMessage(
        reason instanceof Error
          ? reason.message
          : "The course could not be joined.",
      );
      setWorking(false);
    }
  };

  return (
    <div className="academyEnrollment">
      <button
        className="academyJoinButton"
        type="button"
        disabled={working}
        onClick={() => void join()}
      >
        {working ? "Joining…" : "Join free course"}
      </button>
      <Link className="academyEnrollmentSecondary" href="/academy/library">Open learner library</Link>
      <p>Free enrollment creates account-backed course progress. No checkout is involved.</p>
      {message && <div className="academyEnrollmentMessage" role="alert">{message}</div>}
    </div>
  );
}
