"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type EnrollmentActionProps = {
  accessModel: string;
  courseId: string;
  signInHref: string;
  signedIn: boolean;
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
}: EnrollmentActionProps) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");

  if (accessModel !== "free") {
    const invitation = accessModel === "invitation";
    return (
      <div className="academyEnrollment academyEnrollmentUnavailable">
        <button type="button" disabled>
          {invitation ? "Invitation access unavailable" : "Paid enrollment unavailable"}
        </button>
        <p>
          {invitation
            ? "Invitation enrollment is not available in this release."
            : "Checkout and paid enrollment are not configured in this release."}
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
