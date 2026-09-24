"use client";

import { useState } from "react";

type MigrationResult = {
  migration?: string;
  state?: string;
  verified?: boolean;
  error?: string;
  message?: string;
};

export default function DirectStreamSchemaControl() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<MigrationResult | null>(null);

  async function applyMigration() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/studio/schema/direct-stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const payload = (await response.json().catch(() => ({}))) as MigrationResult;
      setResult(
        response.ok
          ? payload
          : {
              error: payload.error ?? "DIRECT_STREAM_MIGRATION_FAILED",
              message: payload.message ?? "The migration could not be verified.",
            },
      );
    } catch {
      setResult({
        error: "DIRECT_STREAM_MIGRATION_UNREACHABLE",
        message: "The owner operation could not reach TNGo Studio. No success was recorded.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void applyMigration()}
        style={{
          minHeight: 48,
          marginTop: 20,
          border: 0,
          background: "#e9282e",
          color: "white",
          padding: "0 22px",
          fontWeight: 900,
          textTransform: "uppercase",
          cursor: busy ? "wait" : "pointer",
          opacity: busy ? 0.7 : 1,
        }}
      >
        {busy ? "Verifying migration…" : "Verify and apply migration 0021"}
      </button>
      {result && (
        <p
          role="status"
          style={{
            marginTop: 18,
            border: `1px solid ${result.verified ? "#657a39" : "#9d3c35"}`,
            padding: 14,
            color: result.verified ? "#cfe69a" : "#ffb5ac",
            lineHeight: 1.5,
          }}
        >
          {result.verified
            ? `Migration ${result.migration} is verified (${result.state}).`
            : `${result.error}: ${result.message}`}
        </p>
      )}
    </div>
  );
}
