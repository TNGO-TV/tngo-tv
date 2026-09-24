"use client";
import { useState } from "react";

type Course = { id: string; title: string; role: string; status: string; version: number; accessModel: string; paywallEnabled?: boolean };
export function CoursePaywallControl({ course, onChanged }: { course: Course; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const enabled = course.accessModel === "paid" && course.paywallEnabled !== false;
  const editable = course.role === "owner" && course.status !== "archived" && course.accessModel === "paid";
  async function change(next: boolean) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/academy-studio/courses/${encodeURIComponent(course.id)}/paywall`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: next, expectedVersion: course.version }) });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "The paywall could not be changed.");
      await onChanged();
      setMessage(next ? "Paywall on. Payment is required for learners without a valid purchase." : "Paywall off. Signed-in learners can join for free.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The paywall could not be changed."); }
    finally { setBusy(false); }
  }
  return <section className="csCommerce csPaywallControl" aria-label="Class paywall controls">
    <h3>Class paywall</h3><p role="status"><strong>{enabled ? "ON · Payment required" : "OFF · Free enrollment"}</strong></p>
    <p>Turning the paywall off keeps your saved price and lets signed-in learners join for free. Turning it on again requires payment from learners without a valid purchase. Existing purchases and lesson progress are preserved.</p>
    <div className="csActionGrid">
      <button type="button" aria-pressed={enabled} disabled={!editable || busy || enabled} onClick={() => void change(true)}>Turn paywall on</button>
      <button type="button" aria-pressed={!enabled} disabled={!editable || busy || !enabled} onClick={() => void change(false)}>Turn paywall off</button>
    </div>
    {busy && <p role="status">Saving paywall setting…</p>}
    {message && <p role="status">{message}</p>}
    {course.accessModel !== "paid" ? <p>This is a free class. Set a one-time price in a draft before using a paywall.</p> : course.role !== "owner" ? <p>Only the TNGO owner can change this setting.</p> : course.status === "archived" ? <p>Archived classes cannot change access.</p> : <p>This control also works for published classes. It does not publish a draft or activate checkout. Payments remain test-only.</p>}
  </section>;
}
