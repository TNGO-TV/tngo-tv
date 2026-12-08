"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import "../directory.css";
import "./accounts.css";

type Inventory = { checkedAt: string; counts: Record<string, number> };
const metricGroups = [
  [
    ["organizationAccess", "Active organisation grants"],
    ["owners", "Owner grants"],
    ["channelAccess", "Active channel grants"],
    ["pendingInvitations", "Pending invitations"],
  ],
  [
    ["activeDevices", "Active TV devices"],
    ["openDeviceApprovals", "Open TV approvals"],
    ["viewingHistory", "Viewing history records"],
    ["progressReceipts", "Viewing progress receipts"],
  ],
  [
    ["enrollments", "Course enrollments"],
    ["checkoutOrders", "Checkout orders"],
  ],
] as const;
const metrics = metricGroups.flat();

function validInventory(value: unknown): value is Inventory {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<Inventory>;
  const counts = result.counts;
  return (
    typeof result.checkedAt === "string" &&
    Number.isFinite(Date.parse(result.checkedAt)) &&
    !!counts &&
    typeof counts === "object" &&
    metrics.every(([key]) => Number.isSafeInteger(counts[key]) && counts[key] >= 0)
  );
}

export default function AccountsPage() {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/studio/account-inventory", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Account access counts could not be loaded. Please try again.");
        const result: unknown = await response.json();
        if (!validInventory(result)) throw new Error("Account access counts are unavailable.");
        return result;
      })
      .then((result) => {
        if (!controller.signal.aborted) setInventory(result);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Account access counts could not be loaded. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [refresh]);
  return (
    <main className="studioDirectory studioAccounts">
      <p>TNGO Studio</p>
      <h1>Accounts &amp; access</h1>
      <section aria-labelledby="account-access-title">
        <h2 id="account-access-title">Account access</h2>
        <div>
          <p className="inventoryLabel">Account access counts</p>
          {metricGroups.map((group) => (
            <div className="inventoryRow" key={group[0][0]}>
              <dl>
                {group.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{inventory?.counts[key] ?? "—"}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <div className="inventoryActions">
          <button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError("");
              setInventory(null);
              setRefresh((value) => value + 1);
            }}
          >
            {busy ? "Checking…" : "Refresh counts"}
          </button>
          <Link href="/studio">← TNGO Studio</Link>
        </div>
        {busy && <p role="status">Loading account access counts…</p>}
        {error && <p role="alert">{error}</p>}
        {inventory && (
          <p>
            Checked{" "}
            <time dateTime={inventory.checkedAt}>
              {new Date(inventory.checkedAt).toLocaleString()}
            </time>
            . Active sessions exclude expired or revoked access.
          </p>
        )}
      </section>
      <section>
        <h2>What these counts mean</h2>
        <div className="inventoryGuidance">
          <p>Review the access grants and viewing records held by TNGO.</p>
          <p>
            These are access grants and records, not a count of people. One person can have several
            grants. Clerk registrations are managed separately.
          </p>
          <p>
            Review TV access, playback links and viewing history alongside channel grants when
            investigating access issues.
          </p>
        </div>
        <Link href="/studio/channel-access">Manage channel access →</Link>
      </section>
    </main>
  );
}
