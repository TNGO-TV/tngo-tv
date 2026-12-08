"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type EnrollmentActionProps = {
  accessModel: "free" | "paid";
  courseId: string;
  signInHref: string;
  signedIn: boolean;
  hasAccess?: boolean;
};

const library = (
  <Link className="tv-btn-ghost" href="/academy/library">
    My learning
  </Link>
);

/** The course's one action: continue, buy (Stripe Payment Element only, embedded on
 * /academy/purchase), sign in, or join a free course. */
export function AcademyEnrollmentAction({
  accessModel,
  courseId,
  signInHref,
  signedIn,
  hasAccess = false,
}: EnrollmentActionProps) {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const learn = `/academy/learn/${encodeURIComponent(courseId)}`;

  if (signedIn && hasAccess)
    return (
      <div className="tv-actions">
        <Link className="tv-btn-lime" href={learn}>
          Continue learning
        </Link>
        {library}
      </div>
    );
  if (accessModel === "paid")
    return (
      <div className="tv-actions">
        <Link
          className="tv-btn-lime"
          href={signedIn ? `/academy/purchase/${encodeURIComponent(courseId)}` : signInHref}
        >
          Buy course
        </Link>
        {library}
      </div>
    );
  if (!signedIn)
    return (
      <div className="tv-actions">
        <Link className="tv-btn-lime" href={signInHref}>
          Sign in
        </Link>
        {library}
      </div>
    );

  const join = async () => {
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch(`/api/academy/courses/${encodeURIComponent(courseId)}/enroll`, {
        method: "POST",
        cache: "no-store",
        headers: { accept: "application/json" },
      });
      const result = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) throw new Error(result?.message || "The course could not be joined.");
      router.push(`/academy/learn/${encodeURIComponent(courseId)}`);
      router.refresh();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "The course could not be joined.");
      setWorking(false);
    }
  };

  return (
    <div className="tv-actions">
      <button className="tv-btn-lime" type="button" disabled={working} onClick={() => void join()}>
        {working ? "Joining…" : "Join free"}
      </button>
      {library}
      {message && (
        <p className="tv-status w-full" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
