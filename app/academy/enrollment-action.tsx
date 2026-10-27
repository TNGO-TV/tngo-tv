"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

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

  if (signedIn && hasAccess) {
    return <div className="academyEnrollment">
      <Link className="academyJoinButton" href={`/academy/learn/${encodeURIComponent(courseId)}`}>Continue learning</Link>
      <Link className="academyEnrollmentSecondary" href="/academy/library">My learning</Link>
    </div>;
  }

  // Paid Academy checkout is Stripe Payment Element only (docs/specs/academy.md).
  // Odoo courses use /academy/purchase. Hosted Checkout is not offered on visitor pages.
  if (accessModel === "paid") {
    if (!courseId.startsWith("odoo_")) {
      return (
        <div className="academyEnrollment academyEnrollmentUnavailable">
          <button type="button" disabled>
            Unavailable
          </button>
          <Link href="/academy/library">My learning</Link>
        </div>
      );
    }
    return (
      <div className="academyEnrollment">
        <Link className="academyJoinButton" href={signedIn ? `/academy/purchase/${encodeURIComponent(courseId)}` : signInHref}>
          Buy course
        </Link>
        <Link className="academyEnrollmentSecondary" href="/academy/library">My learning</Link>
      </div>
    );
  }
  if (accessModel !== "free") {
    void testCheckoutAvailable;
    return (
      <div className="academyEnrollment academyEnrollmentUnavailable">
        <button type="button" disabled>
          Unavailable
        </button>
        <Link href="/academy/library">My learning</Link>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="academyEnrollment">
        <Link className="academyJoinButton" href={signInHref}>Sign in</Link>
        <Link className="academyEnrollmentSecondary" href="/academy/library">My learning</Link>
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
        {working ? "Joining…" : "Join free"}
      </button>
      <Link className="academyEnrollmentSecondary" href="/academy/library">My learning</Link>
      {message && <div className="academyEnrollmentMessage" role="alert">{message}</div>}
    </div>
  );
}
