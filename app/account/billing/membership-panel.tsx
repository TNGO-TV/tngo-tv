"use client";
import { OutboundLink } from "../../outbound-link";
import { useEffect, useState } from "react";
import type { membershipAccount } from "../../../lib/server/membership-account";
import { PlanChoice } from "../../welcome/plan-buttons";
import "../../access-kit/access.css";
import "../../welcome/welcome.css";
type Model = Awaited<ReturnType<typeof membershipAccount>>;
const endpoint = "/api/account/subscription/membership/manage";
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const statuses: Record<string, string> = {
  active: "Active",
  past_due: "Payment overdue",
  inactive: "Inactive",
  unpaid: "Unpaid",
  canceled: "Canceled",
  refunded: "Refunded",
  disputed: "Under review",
};
function membershipStatus(data: Model) {
  if (!data.status) return "No active membership yet. Choose a plan below.";
  if (data.status === "active" && !data.active) return "Period ended";
  return statuses[data.status];
}
export default function MembershipPanel() {
  const [data, setData] = useState<Model | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw Error();
        const model = (await res.json()) as Model;
        if (!controller.signal.aborted) setData(model);
      } catch {
        if (!controller.signal.aborted) {
          setData(null);
          setNotice("Membership could not load.");
        }
      }
    })();
    return () => controller.abort();
  }, [revision]);
  async function change(action: string) {
    if (!data || busy) return;
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          version: data.version,
        }),
      });
      if (res.ok && action === "payment_method") {
        const session = (await res.json()) as { url: string };
        window.location.assign(session.url);
        return;
      }
      setNotice(res.ok ? "Awaiting confirmation." : "Membership could not be updated.");
      refresh((n) => n + 1);
    } catch {
      setNotice("Membership could not be updated.");
    } finally {
      setBusy(false);
    }
  }
  const overdue = data?.status === "past_due" || data?.status === "unpaid";
  const outstanding = overdue && data?.invoices.find((i) => i.status === "open" && i.url);
  return (
    <section className="creatorBilling" aria-label="Membership">
      <h2>Membership</h2>
      {data && (
        <>
          {data.complimentary && (
            <p>
              Complimentary membership ·{" "}
              {data.complimentary.periodEnd
                ? "Until " + date(data.complimentary.periodEnd)
                : "Until revoked"}
              . No charge for this access.
            </p>
          )}
          {(data.status || !data.complimentary) && <p>{membershipStatus(data)}</p>}
          {!data.status && !data.complimentary && <PlanChoice returnTo="/account/billing" />}
          {data.periodEnd && (
            <p>
              {data.cancelAtPeriodEnd
                ? "Access ends"
                : data.status === "active"
                  ? "Renewal date"
                  : "Period ends"}{" "}
              · {date(data.periodEnd)}
            </p>
          )}
          {(data.status === "active" || data.status === "past_due") && (
            <button
              disabled={busy}
              onClick={() => change(data.cancelAtPeriodEnd ? "resume" : "cancel")}
            >
              {data.cancelAtPeriodEnd ? "Resume membership" : "Cancel at period end"}
            </button>
          )}
          {data.status && (
            <button disabled={busy} onClick={() => change("payment_method")}>
              Update payment method
            </button>
          )}
          {outstanding && outstanding.url && (
            <OutboundLink privateDestination href={outstanding.url}>
              Pay outstanding invoice
            </OutboundLink>
          )}
          <h3>Invoices</h3>
          {data.invoices.length ? (
            <ul>
              {data.invoices.map((i) => (
                <li key={i.id}>
                  {i.url ? (
                    <OutboundLink privateDestination href={i.url}>
                      {i.number}
                    </OutboundLink>
                  ) : (
                    i.number
                  )}{" "}
                  · {date(i.date)} · {i.status}
                </li>
              ))}
            </ul>
          ) : (
            <p>No invoices yet.</p>
          )}
        </>
      )}
      <p role="status">{notice || (!data ? "Loading membership…" : "")}</p>
      {notice && (
        <button
          onClick={() => {
            setNotice("");
            refresh((n) => n + 1);
          }}
        >
          Refresh
        </button>
      )}
    </section>
  );
}
