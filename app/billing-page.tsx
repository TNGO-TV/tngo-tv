"use client";
import { useEffect, useState, useRef, useCallback, type FormEvent } from "react";
import { useCustomerSessionEnabled } from "./account/account-panel";
import { useAuth, useTrigger } from "./account/trigger-session";
import { usePathname, useRouter } from "next/navigation";
import { billingSessionMatches } from "../lib/client/billing-identity";
import { hasCustomerSession } from "../lib/client/customer-session";
import "./billing-page.css";
import { billingSignInDestination } from "../lib/auth/billing-return";
import { PageHead } from "./ui/page-head";
type Row = {
  id: string;
  page_key?: string;
  title?: string;
  starts_at?: string;
  ends_at?: string;
  amount_minor?: number;
  currency?: string;
  status?: string;
  message?: string;
  sender_name?: string;
  reply_email?: string;
  payment_url?: string;
  created_at?: string;
};
type Props = {
  scope: string;
  title: string;
  lede?: string;
  list: string;
  /** Shown when the list is empty. */
  empty?: string;
  /** The section the page belongs to, for its breadcrumb. Defaults to the member account. */
  area?: readonly [string, string];
  fields?: readonly string[];
  action?: string | null;
  rowAction?: string | null;
  nav: readonly (readonly [string, string])[];
  studioWorkspace?: boolean;
};
const AREA = ["Account", "/account"] as const;
// A booking in one of these states can no longer be cancelled.
const CLOSED = ["cancelled", "refunded", "refunding", "disputed", "failed", "expired"];
const money = (r: Row) =>
  typeof r.amount_minor === "number"
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: r.currency || "USD" }).format(
        r.amount_minor / 100,
      )
    : "";
export function BillingPage(p: Props) {
  const enabled = useCustomerSessionEnabled();
  return enabled ? (
    <AuthenticatedBillingPage {...p} />
  ) : (
    <BillingSessionPage {...p} identity={null} live={null} />
  );
}
function AuthenticatedBillingPage(p: Props) {
  const live = useTrigger();
  const { isLoaded, userId, sessionId } = useAuth();
  return (
    <BillingSessionPage
      key={
        p.scope + ":" + (isLoaded ? (userId ?? "signed-out") : "loading") + ":" + (sessionId ?? "")
      }
      {...p}
      live={live}
      identity={isLoaded && userId && sessionId ? { userId, sessionId } : null}
    />
  );
}
function BillingSessionPage(
  p: Props & {
    identity: { userId: string; sessionId: string } | null;
    live: { user?: { id: string } | null; session?: { id: string } | null } | null;
  },
) {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = useCallback(
    () =>
      mounted.current &&
      billingSessionMatches(p.identity, p.live?.user?.id, p.live?.session?.id) &&
      hasCustomerSession(),
    [p.identity, p.live],
  );
  const router = useRouter();
  const pathname = usePathname() || "/account";
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function refresh(signal?: AbortSignal, cursor?: string) {
    if (p.scope !== "availability" && !current()) return;
    const res = await fetch(
      "/api/billing/" + p.scope + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      { cache: "no-store", signal },
    );
    if (!mounted.current || (p.scope !== "availability" && !current())) return;
    if (res.ok) {
      const data = (await res.json()) as { rows?: Row[]; nextCursor?: string | null };
      if (mounted.current && (p.scope === "availability" || current())) {
        setRows((previous) =>
          cursor
            ? [...previous, ...(data.rows ?? [])].filter(
                (row, index, all) =>
                  all.findIndex((r) => (r.page_key ?? r.id) === (row.page_key ?? row.id)) === index,
              )
            : (data.rows ?? []),
        );
        setNextCursor(data.nextCursor ?? null);
      }
    } else setNotice(res.status === 403 ? "Access required" : "Unavailable");
  }
  useEffect(() => {
    const controller = new AbortController();
    if (p.scope === "availability" || current())
      void fetch("/api/billing/" + p.scope, { cache: "no-store", signal: controller.signal })
        .then(async (res) => {
          if (!controller.signal.aborted && (p.scope === "availability" || current())) {
            if (res.ok) {
              const data = (await res.json()) as { rows?: Row[]; nextCursor?: string | null };
              if (!controller.signal.aborted && (p.scope === "availability" || current())) {
                setRows(data.rows ?? []);
                setNextCursor(data.nextCursor ?? null);
              }
            } else setNotice(res.status === 403 ? "Access required" : "Unavailable");
          }
        })
        .catch(() => {
          if (!controller.signal.aborted && (p.scope === "availability" || current()))
            setNotice("Unavailable");
        });
    return () => controller.abort();
  }, [p.scope, current]);
  async function mutate(input: Record<string, unknown>) {
    if (!current()) {
      router.push(
        "/sign-in?return_to=" +
          encodeURIComponent(billingSignInDestination(window.location.pathname)),
      );
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/billing/" + (p.scope === "availability" ? "bookings" : p.scope), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...input, editorAccountUserId: p.identity!.userId }),
      });
      const result = (await r.json()) as { code?: string; url?: string };
      if (!current()) return;
      if (!r.ok) {
        setNotice(result.code === "PAYMENT_PENDING" ? "Payment pending" : "Unavailable");
        return;
      }
      if (result.url) {
        const u = new URL(result.url);
        if (
          u.protocol === "https:" &&
          [
            "checkout.stripe.com",
            "invoice.stripe.com",
            "pay.stripe.com",
            "connect.stripe.com",
          ].includes(u.hostname)
        ) {
          window.location.assign(u.toString());
          return;
        }
      }
      await refresh();
      if (current()) setNotice("Saved");
    } catch {
      if (current()) setNotice("Unavailable");
    } finally {
      if (current()) setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const price = String(data.get("Price") ?? "");
    if (!/^\d+(?:\.\d{1,2})?$/.test(price)) {
      setNotice("Enter price");
      return;
    }
    const [dollars, cents = ""] = price.split(".");
    const amountMinor = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
    void mutate({
      action: p.scope === "instructor" ? "availability" : "create",
      title: String(data.get("Title") ?? ""),
      starts: data.get("Starts") ? new Date(String(data.get("Starts"))).toISOString() : "",
      ends: data.get("Ends") ? new Date(String(data.get("Ends"))).toISOString() : "",
      account: String(data.get("Account") ?? ""),
      beneficiaryAccount: String(data.get("Creator") ?? ""),
      amountMinor,
    });
  }
  function csv() {
    if (!current()) return;
    const link = document.createElement("a");
    link.href = "/api/billing/enquiries?format=csv";
    link.download = "";
    link.click();
  }
  function rowClick(row: Row) {
    if (p.scope !== "availability" && !current()) return;
    if (p.scope === "availability") void mutate({ action: "book", slotId: row.id });
    else if (p.rowAction === "Cancel") void mutate({ action: "cancel", id: row.id });
    else if (p.rowAction === "Pay") void mutate({ action: "pay", id: row.id });
    else if (["invoices", "advertising-studio", "creator-settlements"].includes(p.scope)) {
      window.open(
        "/api/billing/" + p.scope + "?document=" + encodeURIComponent(row.id),
        "_blank",
        "noopener,noreferrer",
      );
    } else if (row.payment_url) {
      const u = new URL(row.payment_url);
      if (
        u.protocol === "https:" &&
        ["invoice.stripe.com", "pay.stripe.com", "checkout.stripe.com"].includes(u.hostname)
      )
        window.location.assign(u.toString());
    }
  }
  if (p.studioWorkspace) {
    const fieldPlaceholder = (label: string) => {
      switch (label) {
        case "Account":
          return "Account email or ID";
        case "Creator":
          return "Creator account (optional)";
        case "Price":
          return "0.00";
        case "Starts":
        case "Ends":
          return "YYYY-MM-DD HH:MM";
        default:
          return `Enter ${label.toLowerCase()}`;
      }
    };
    const visibleRows = rows.filter((row) => row.title || row.sender_name || row.reply_email);
    return (
      <main id="billing-studio-surface" className="billingStudioWorkspace">
        <header className="billingStudioHeader">
          <div>
            <p className="billingStudioKicker">TNGO STUDIO</p>
            <h1>{p.title}</h1>
            {p.lede ? <p className="billingStudioLede">{p.lede}</p> : null}
          </div>
          {p.nav.length ? (
            <nav className="billingStudioNav" aria-label={p.title}>
              {p.nav.map(([label, href]) => (
                <a key={label} href={href}>
                  {label}
                </a>
              ))}
            </nav>
          ) : null}
        </header>

        {notice ? (
          <p className="billingStudioNotice" role="status">
            {notice}
          </p>
        ) : null}

        {p.fields?.length ? (
          <section className="billingStudioCard" aria-label={p.action ?? p.title}>
            <h2>{p.action ?? "Create"}</h2>
            <form className="billingStudioForm" onSubmit={submit}>
              {p.fields.map((label) => (
                <label key={label}>
                  <span>{label}</span>
                  <input
                    name={label}
                    aria-label={label}
                    placeholder={fieldPlaceholder(label)}
                    required={label !== "Creator"}
                    type="text"
                    onFocus={(e) => {
                      if (["Starts", "Ends"].includes(label)) {
                        e.currentTarget.type = "datetime-local";
                      }
                    }}
                    onBlur={(e) => {
                      if (!e.currentTarget.value) e.currentTarget.type = "text";
                    }}
                    inputMode={label === "Price" ? "decimal" : undefined}
                    maxLength={200}
                  />
                </label>
              ))}
              <button type="submit" disabled={busy} className="billingStudioBtnPrimary">
                {p.action}
              </button>
            </form>
          </section>
        ) : null}

        <section className="billingStudioCard" aria-label={p.list}>
          <h2>{p.list}</h2>
          {visibleRows.length ? (
            <div className="billingStudioList">
              {visibleRows.map((row) => {
                const heading = row.title || row.sender_name || row.reply_email || row.id;
                const details = [
                  row.sender_name && row.title ? row.sender_name : null,
                  row.reply_email && row.reply_email !== heading ? row.reply_email : null,
                  row.starts_at ? new Date(row.starts_at).toLocaleString() : null,
                  money(row),
                  row.status,
                  row.message,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <article key={row.page_key ?? row.id} className="billingStudioRow">
                    <div className="billingStudioRowMeta">
                      <h3>{heading}</h3>
                      {details ? <p>{details}</p> : null}
                    </div>
                    <div className="billingStudioRowActions">
                      {p.rowAction ? (
                        <button
                          type="button"
                          className="billingStudioBtnSecondary"
                          disabled={
                            busy || (p.rowAction === "Cancel" && CLOSED.includes(row.status ?? ""))
                          }
                          onClick={() => rowClick(row)}
                        >
                          {p.rowAction}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="billingStudioEmpty">No records yet.</p>
          )}
        </section>

        {p.scope === "enquiries" || p.scope === "creator-settlements" ? (
          <div className="billingStudioFooterActions">
            {p.scope === "enquiries" ? (
              <button
                type="button"
                className="billingStudioBtnPrimary"
                onClick={csv}
                disabled={!p.identity}
              >
                Download CSV
              </button>
            ) : null}
            {p.scope === "creator-settlements" ? (
              <div>
                <p>
                  Connect your Stripe Express payout account to receive creator settlement payouts
                  and view invoice statements.
                </p>
                <button
                  type="button"
                  className="billingStudioBtnPrimary"
                  onClick={() => void mutate({ action: "connect" })}
                  disabled={busy}
                >
                  Connect Stripe payout account
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </main>
    );
  }
  const rowDetails = (row: Row) =>
    [
      row.starts_at ? new Date(row.starts_at).toLocaleString() : null,
      money(row),
      row.status,
      row.message,
    ]
      .filter(Boolean)
      .join(" · ");
  const listed = rows.filter((row) => row.title);
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        narrow
        crumbs={[{ label: (p.area ?? AREA)[0], href: (p.area ?? AREA)[1] }, { label: p.title }]}
        eyebrow={(p.area ?? AREA)[0]}
        title={p.title}
      >
        <nav aria-label={p.title} className="tv-actions mt-6">
          {p.nav.map(([label, href]) => (
            <a key={label} href={href} className="tv-btn-ghost">
              {label}
            </a>
          ))}
        </nav>
      </PageHead>
      <section className="tv-section" aria-labelledby="billing-list">
        <div className="tv-container tv-container--narrow grid gap-6">
          {notice ? (
            <p className="tv-status" role="status">
              {notice}
            </p>
          ) : null}
          <h2 id="billing-list" className="tv-h2">
            {p.list}
          </h2>
          {listed.length ? (
            <ul className="grid gap-3">
              {listed.map((row) => (
                <li
                  key={row.page_key ?? row.id}
                  className="tv-panel flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="text-base font-bold text-white">{row.title}</h3>
                    {rowDetails(row) ? (
                      <p className="tv-mono mt-1 text-xs text-tv-muted">{rowDetails(row)}</p>
                    ) : null}
                  </div>
                  <div className="tv-actions">
                    {p.rowAction ? (
                      <button
                        type="button"
                        className="tv-btn-ghost"
                        disabled={
                          busy || (p.rowAction === "Cancel" && CLOSED.includes(row.status ?? ""))
                        }
                        onClick={() => rowClick(row)}
                      >
                        {p.rowAction}
                      </button>
                    ) : null}
                    {p.scope === "bookings" ? (
                      <button
                        type="button"
                        className="tv-btn-lime"
                        disabled={busy || !["creating", "open"].includes(row.status ?? "")}
                        onClick={() => void mutate({ action: "pay", id: row.id })}
                      >
                        Pay
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tv-empty">{p.empty ?? "Nothing here yet."}</p>
          )}
          {nextCursor && (
            <button
              type="button"
              className="tv-btn-lime"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refresh(undefined, nextCursor);
                } catch {
                  setNotice("Unavailable");
                } finally {
                  setBusy(false);
                }
              }}
            >
              Load more
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
