"use client";
import { useEffect, useState } from "react";
import type { CustomerBillingHistory } from "../../lib/server/customer-billing";
import { MetricStrip, MixReport } from "../brand-studio/executive-dashboard";
export function AccountOverview() {
  const [result, setResult] = useState<CustomerBillingHistory | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/account/billing", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw Error();
        return (await response.json()) as CustomerBillingHistory;
      })
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);
  const status = failed
    ? "Purchase history unavailable"
    : result
      ? result.hasMore
        ? "Latest 50 purchases"
        : "Recorded course purchases"
      : "Loading…";
  const count = (state: string) =>
    result?.orders.filter((order) => order.status === state).length ?? null;
  return (
    <>
      <MetricStrip
        metrics={[
          { label: "Course purchases", value: result?.orders.length ?? null, detail: status },
          { label: "Paid", value: count("paid"), detail: status },
          { label: "Open", value: count("open"), detail: status },
          { label: "Refunded", value: count("refunded"), detail: status },
          { label: "Disputed", value: count("disputed"), detail: status },
        ]}
      />
      {result ? (
        <MixReport
          title="Course purchase status"
          rows={["paid", "open", "refunded", "disputed"].map((state) => ({
            label: state[0].toUpperCase() + state.slice(1),
            count: count(state) ?? 0,
          }))}
        />
      ) : (
        <p role="status">{status}</p>
      )}
    </>
  );
}
