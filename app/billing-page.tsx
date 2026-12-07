"use client";
import { useEffect, useState, useRef, useCallback, type FormEvent } from "react";
import { useCustomerSessionEnabled } from "./account/account-panel";
import { useAuth, useClerk } from "@clerk/react";
import { usePathname, useRouter } from "next/navigation";
import { FoundationsHeader } from "./foundations-header";
import { HomeBottomNav } from "./editorial/home-bottom-nav";
import { TvFocus } from "./watch/tv-focus";
import { TextPlaceholder } from "./home-sections/placecard";
import { billingSessionMatches } from "../lib/client/billing-identity";
import { hasCustomerSession } from "../lib/client/customer-session";
import "./billing-page.css";
import { billingSignInDestination } from "../lib/auth/billing-return";
import { billingFrameNodes } from "./billing-frame-map";
import { FigmaLayoutView, type RouteLayouts } from "./figma-layouts/figma-layout-view";
import { billingFrameBindings } from "./billing-frame-bindings";
import { subscribeViewport, viewportWidth } from "./viewport";
type Row = {
  id: string;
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
  layouts?: RouteLayouts;
  scope: string;
  title: string;
  list: string;
  frames: readonly string[];
  dark?: boolean;
  fields?: readonly string[];
  action?: string | null;
  rowAction?: string | null;
  nav: readonly (readonly [string, string])[];
  studioWorkspace?: boolean;
};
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
  const live = useClerk();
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
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [frame, setFrame] = useState(p.frames[1]);
  const nodes = billingFrameNodes[frame as keyof typeof billingFrameNodes];
  useEffect(() => {
    const update = () => {
      const w = viewportWidth();
      setFrame(p.frames[w < 768 ? 0 : w >= 1600 ? 2 : 1]);
    };
    update();
    return subscribeViewport(update);
  }, [p.frames]);
  async function refresh(signal?: AbortSignal) {
    if (p.scope !== "availability" && !current()) return;
    const res = await fetch("/api/billing/" + p.scope, { cache: "no-store", signal });
    if (!mounted.current || (p.scope !== "availability" && !current())) return;
    if (res.ok) {
      const data = (await res.json()) as { rows?: Row[] };
      if (mounted.current && (p.scope === "availability" || current())) setRows(data.rows ?? []);
    } else setNotice(res.status === 403 ? "Access required" : "Unavailable");
  }
  useEffect(() => {
    const controller = new AbortController();
    if (p.scope === "availability" || current())
      void fetch("/api/billing/" + p.scope, { cache: "no-store", signal: controller.signal })
        .then(async (res) => {
          if (!controller.signal.aborted && (p.scope === "availability" || current())) {
            if (res.ok) {
              const data = (await res.json()) as { rows?: Row[] };
              if (!controller.signal.aborted && (p.scope === "availability" || current()))
                setRows(data.rows ?? []);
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
        body: JSON.stringify({ ...input, editorAccountUserId: "clerk:" + p.identity!.userId }),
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
                  <article key={row.id} className="billingStudioRow">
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
                            busy ||
                            (p.rowAction === "Cancel" &&
                              [
                                "cancelled",
                                "refunded",
                                "refunding",
                                "disputed",
                                "failed",
                                "expired",
                              ].includes(row.status ?? ""))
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
              <button
                type="button"
                className="billingStudioBtnPrimary"
                onClick={() => void mutate({ action: "connect" })}
                disabled={busy}
              >
                Connect
              </button>
            ) : null}
          </div>
        ) : null}
      </main>
    );
  }
  // The approved frame for this route, when supplied (exact node geometry; same API actions).
  // Frame buttons dispatch a page event so actions run outside render (see the effect below).
  if (p.layouts) {
    const formId = "billing-form-" + p.scope;
    const fire = (detail: { action: string; id?: string }) => () =>
      window.dispatchEvent(new CustomEvent("tngo-billing-action", { detail }));
    const views = rows
      .filter((row) => row.title)
      .map((row) => ({
        id: row.id,
        title: row.title ?? "",
        label: [
          row.starts_at ? new Date(row.starts_at).toLocaleString() : null,
          money(row),
          row.status,
          row.message,
        ]
          .filter(Boolean)
          .join(" · "),
        actions: [
          ...(p.rowAction
            ? [
                {
                  label: p.rowAction,
                  onClick: fire({ action: "row", id: row.id }),
                  disabled:
                    p.rowAction === "Cancel" &&
                    [
                      "cancelled",
                      "refunded",
                      "refunding",
                      "disputed",
                      "failed",
                      "expired",
                    ].includes(row.status ?? ""),
                },
              ]
            : []),
          ...(p.scope === "bookings"
            ? [
                {
                  label: "Pay",
                  onClick: fire({ action: "pay", id: row.id }),
                  disabled: !["creating", "open"].includes(row.status ?? ""),
                },
              ]
            : []),
        ],
      }));
    const extra =
      p.scope === "enquiries"
        ? { label: "Download CSV", onClick: fire({ action: "csv" }), disabled: !p.identity }
        : p.scope === "creator-settlements"
          ? { label: "Connect", onClick: fire({ action: "connect" }) }
          : undefined;
    const bindings = billingFrameBindings(p.layouts, {
      formId,
      fields: p.fields ?? [],
      nav: p.nav,
      list: p.list,
      rows: views,
      busy,
      signedIn: Boolean(p.identity),
      extra,
    });
    return (
      <>
        <BillingFrameActions rows={rows} rowClick={rowClick} mutate={mutate} csv={csv} />
        <form id={formId} onSubmit={submit} hidden />
        {notice ? (
          <div className="figmaExactStatus" role="status">
            {notice}
          </div>
        ) : null}
        <FigmaLayoutView layouts={p.layouts} bindings={bindings} />
      </>
    );
  }
  return (
    <main
      id="billing-surface"
      className={"billingPage " + (p.dark ? "billingDark" : "billingLight")}
      data-figma-node={frame}
    >
      <div className="billingHeader" data-figma-node={nodes.header}>
        <FoundationsHeader
          accountNavigation={
            <>
              <a
                href={
                  "/sign-in?return_to=" + encodeURIComponent(billingSignInDestination(pathname))
                }
              >
                Sign in
              </a>
              <a
                className="join"
                href={
                  "/sign-up?return_to=" + encodeURIComponent(billingSignInDestination(pathname))
                }
              >
                Join TNGO
              </a>
            </>
          }
        />
      </div>
      <div className="billingContent" data-figma-node={nodes.content}>
        <h1 data-figma-node={nodes.title}>{p.title}</h1>
        <nav className="billingNav" data-figma-node={nodes.nav} aria-label={p.title}>
          {p.nav.map(([label, href], i) => (
            <a
              data-figma-node={nodes.navItems[i]?.id}
              style={{ width: nodes.navItems[i]?.width }}
              key={label}
              href={href}
              data-tv-focus=""
            >
              {label}
            </a>
          ))}
        </nav>
        {p.fields?.length ? (
          <form className="billingForm" data-figma-node={nodes.form?.root} onSubmit={submit}>
            {p.fields.map((label, i) => (
              <label key={label} data-figma-node={nodes.form?.fields[i]?.root}>
                <span data-figma-node={nodes.form?.fields[i]?.label}>{label}</span>
                <input
                  data-figma-node={nodes.form?.fields[i]?.input}
                  name={label}
                  aria-label={label}
                  placeholder="Label"
                  required={label !== "Creator"}
                  type="text"
                  onFocus={(e) => {
                    if (["Starts", "Ends"].includes(label)) e.currentTarget.type = "datetime-local";
                  }}
                  onBlur={(e) => {
                    if (!e.currentTarget.value) e.currentTarget.type = "text";
                  }}
                  inputMode={label === "Price" ? "decimal" : undefined}
                  maxLength={200}
                  data-tv-focus=""
                />
              </label>
            ))}
            <button
              data-figma-node={nodes.form?.button}
              style={{ width: nodes.form?.buttonWidth }}
              disabled={busy}
              className="billingPrimary"
              data-tv-focus=""
            >
              {p.action}
            </button>
          </form>
        ) : null}
        <section className="billingList" data-figma-node={nodes.list} aria-label={p.list}>
          <h2 data-figma-node={nodes.listTitle}>{p.list}</h2>
          {(rows.length
            ? rows
            : Array.from({ length: 3 }, (_, i): Row => ({ id: "placeholder-" + i }))
          ).map((row, i) => {
            const empty = !row.title;
            const rn = nodes.rows[i];
            return (
              <article
                key={row.id}
                className="billingRow"
                data-figma-node={empty ? rn?.root : undefined}
              >
                {empty ? (
                  <>
                    <div data-figma-node={rn?.title}>
                      <TextPlaceholder as="h3" text="Title" />
                    </div>
                    <div data-figma-node={rn?.label}>
                      <TextPlaceholder text="Label" />
                    </div>
                  </>
                ) : (
                  <>
                    <h3>{row.title}</h3>
                    <p>
                      {[
                        row.starts_at ? new Date(row.starts_at).toLocaleString() : null,
                        money(row),
                        row.status,
                        row.message,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </>
                )}
                {p.rowAction ? (
                  <button
                    type="button"
                    data-figma-node={empty ? rn?.buttons[0] : undefined}
                    style={{ width: rn?.buttonWidths[0] }}
                    className="billingSecondary"
                    disabled={
                      empty ||
                      busy ||
                      (["Cancel"].includes(p.rowAction!) &&
                        [
                          "cancelled",
                          "refunded",
                          "refunding",
                          "disputed",
                          "failed",
                          "expired",
                        ].includes(row.status ?? ""))
                    }
                    data-tv-focus=""
                    onClick={() => rowClick(row)}
                  >
                    {p.rowAction}
                  </button>
                ) : null}
                {p.scope === "bookings" ? (
                  <button
                    type="button"
                    data-figma-node={empty ? rn?.buttons[1] : undefined}
                    style={{ width: rn?.buttonWidths[1] }}
                    className="billingSecondary"
                    disabled={empty || busy || !["creating", "open"].includes(row.status ?? "")}
                    data-tv-focus=""
                    onClick={() => void mutate({ action: "pay", id: row.id })}
                  >
                    Pay
                  </button>
                ) : null}
              </article>
            );
          })}
        </section>
        {p.scope === "enquiries" ? (
          <button
            className="billingPrimary"
            data-figma-node={nodes.extra[0]}
            style={{ width: nodes.extraWidths[0] }}
            onClick={csv}
            disabled={!p.identity}
            data-tv-focus=""
          >
            Download CSV
          </button>
        ) : null}
        {p.scope === "creator-settlements" ? (
          <button
            className="billingPrimary"
            data-figma-node={nodes.extra[0]}
            style={{ width: nodes.extraWidths[0] }}
            onClick={() => void mutate({ action: "connect" })}
            disabled={busy}
            data-tv-focus=""
          >
            Connect
          </button>
        ) : null}
        {notice ? <p role="status">{notice}</p> : null}
      </div>
      <div className="billingSpace" />
      <div className="billingBottom" data-figma-node={nodes.bottom ?? undefined}>
        <HomeBottomNav />
      </div>
      <TvFocus rootId="billing-surface" />
    </main>
  );
}

/** Runs frame button actions from the page event, outside render. */
function BillingFrameActions({
  rows,
  rowClick,
  mutate,
  csv,
}: {
  rows: Row[];
  rowClick: (row: Row) => void;
  mutate: (input: Record<string, unknown>) => Promise<void>;
  csv: () => void;
}) {
  useEffect(() => {
    const handle = (event: Event) => {
      const { action, id } = (event as CustomEvent<{ action: string; id?: string }>).detail;
      const row = rows.find((item) => item.id === id);
      if (action === "row" && row) rowClick(row);
      else if (action === "pay" && id) void mutate({ action: "pay", id });
      else if (action === "csv") csv();
      else if (action === "connect") void mutate({ action: "connect" });
    };
    window.addEventListener("tngo-billing-action", handle);
    return () => window.removeEventListener("tngo-billing-action", handle);
  }, [rows, rowClick, mutate, csv]);
  return null;
}
