"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useCustomerSessionEnabled } from "../../account/account-panel";
import type { CommerceAccountingDashboard } from "../../../lib/server/commerce-accounting";
import "./commerce.css";

const money = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount / 100);
const stateLabels: Record<string, string> = {
  paid: "Paid",
  refunded: "Refunded",
  disputed: "Disputed",
};
export default function CommercePage() {
  const enabled = useCustomerSessionEnabled();
  return enabled ? <ClerkCommercePage /> : <CommerceWorkspace />;
}
function ClerkCommercePage() {
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  if (!isLoaded) return <p role="status">Checking your account…</p>;
  if (!isSignedIn || !userId || !sessionId) return <p role="status">Owner access is required.</p>;
  return <CommerceWorkspace key={JSON.stringify([userId, sessionId])} />;
}
function CommerceWorkspace() {
  const [data, setData] = useState<CommerceAccountingDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const reading = useRef<AbortController | null>(null);
  const writing = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setLoading(true);
    setData(null);
    try {
      const response = await fetch("/api/studio/commerce", {
        cache: "no-store",
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      if (!response.ok) throw new Error();
      const payload = (await response.json()) as CommerceAccountingDashboard;
      if (controller.signal.aborted || reading.current !== controller) return;
      setData(payload);
    } catch {
      if (reading.current === controller)
        setError("Reconciliation could not be loaded. Refresh to try again.");
    } finally {
      clearTimeout(timeout);
      if (reading.current === controller) setLoading(false);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      reading.current?.abort();
      reading.current = null;
      writing.current?.abort();
      writing.current = null;
    };
  }, [load]);

  async function prepare(order: CommerceAccountingDashboard["orders"][number]) {
    if (!data || writing.current) return;
    const controller = new AbortController();
    writing.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    setWorking(order.orderId);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/studio/commerce", {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          action: "prepare",
          orderId: order.orderId,
          sourceVersion: order.sourceVersion,
          sourceSha256: order.sourceSha256,
          preparationScope: data.preparationScope,
        }),
      });
      if (!response.ok) throw new Error();
      if (writing.current !== controller) return;
      setNotice("Reconciliation saved. Payouts remain pending.");
      await load();
    } catch {
      if (writing.current === controller) {
        setData(null);
        setError("The save could not be confirmed. Refresh the order status before trying again.");
      }
    } finally {
      clearTimeout(timeout);
      if (writing.current === controller) {
        writing.current = null;
        setWorking(null);
      }
    }
  }
  return (
    <main className="operationsWorkspace commerceWorkspace">
      <header className="commerceHeading">
        <div>
          <p className="studioKicker">COMMERCE</p>
          <h1>Revenue & reconciliation</h1>
          <p>Review course revenue and save the current allocation for bookkeeping.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError("");
            setNotice("");
            void load();
          }}
          disabled={loading || Boolean(working)}
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </header>
      {error && (
        <p className="studioAlert error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="studioAlert success" role="status">
          {notice}
        </p>
      )}
      {loading && <p role="status">Loading reconciliation…</p>}
      {data && (
        <>
          <section className="commerceTerms" aria-label="Commercial terms">
            <article className="studioPanel">
              <h2>Platform share</h2>
              <strong>{data.policy.platformRateBasisPoints / 100}%</strong>
              <p>Of gross revenue before costs.</p>
            </article>
            <article className="studioPanel">
              <h2>Creator plan</h2>
              <strong>
                {data.policy.creator.monthlyFee.amountMinor === null
                  ? "Awaiting price"
                  : money(data.policy.creator.monthlyFee.amountMinor)}{" "}
                <small>/ month</small>
              </strong>
              <p>Subscription collection is not activated.</p>
            </article>
            <article className="studioPanel">
              <h2>Instructor plan</h2>
              <strong>No monthly fee</strong>
              <p>Data is charged per booking. Rates are awaiting configuration.</p>
            </article>
          </section>
          <section className="studioPanel commerceOrders" aria-labelledby="commerce-orders">
            <div className="studioPanelHead">
              <div>
                <p className="studioKicker">PAYMENTS</p>
                <h2 id="commerce-orders">Course orders</h2>
              </div>
              <span>{data.orders.length} verified records</span>
            </div>
            <p>
              Allocations use confirmed payment evidence. Refunded orders reconcile to zero;
              disputed amounts remain held. These records do not release payouts or post invoices.
            </p>
            {!data.orders.length ? (
              <p className="studioEmpty">No confirmed orders are available for reconciliation.</p>
            ) : (
              <div className="commerceTableWrap">
                <table>
                  <caption className="commerceSrOnly">
                    Course orders and gross revenue allocation in US dollars
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Status</th>
                      <th scope="col">Gross</th>
                      <th scope="col">Refunded</th>
                      <th scope="col">TNGo share</th>
                      <th scope="col">Participant share</th>
                      <th scope="col">Reconciliation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((order) => (
                      <tr key={order.orderId}>
                        <th scope="row">
                          <span>{order.orderId}</span>
                          <small>Course {order.courseId}</small>
                        </th>
                        <td>
                          {stateLabels[order.status] ?? "Status unavailable"}
                          {order.settlement === "held" && <small>Settlement held</small>}
                        </td>
                        <td>{money(order.allocation.grossMinor)}</td>
                        <td>{money(order.allocation.refundedMinor)}</td>
                        <td>{money(order.allocation.platformMinor)}</td>
                        <td>{money(order.allocation.participantMinor)}</td>
                        <td>
                          {order.receiptId ? (
                            <span>
                              Saved<small>{new Date(order.preparedAt!).toLocaleString()}</small>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(working) || loading}
                              onClick={() => void prepare(order)}
                            >
                              {working === order.orderId ? "Saving…" : "Save reconciliation"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data.hasMore && <p>Showing the 50 most recently updated orders.</p>}
          </section>
        </>
      )}
    </main>
  );
}
