import { logError } from "../../../lib/server/log";
import CreatorSubscriptionPanel from "./subscription-panel";
import { getD1 } from "../../../db";
import { getCustomerBillingHistory } from "../../../lib/server/customer-billing";
import { requireCustomerUser } from "../../customer-auth";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import layouts from "../../figma-layouts/data/account--billing.json";
import "./billing.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Billing history | TNGO",
  robots: { index: false, follow: false },
};
const labels: Record<string, string> = {
  creating: "Preparing checkout",
  open: "Checkout open",
  processing: "Payment pending",
  paid: "Payment confirmed",
  expired: "Checkout expired",
  failed: "Payment failed",
  refunded: "Refunded",
  disputed: "Under review",
  verification_pending: "Payment confirmation pending",
};
const money = (minor: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
const day = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
};
type Row = { key: string; text: string; href?: string };

/** The approved Billing history frame (360:4777 family): one record per course order (the
 * frame's record layer repeats), then Your account and the creator subscription. */
export default async function BillingPage() {
  const user = await requireCustomerUser("/account/billing");
  let rows: Row[];
  try {
    const billing = await getCustomerBillingHistory(
      getD1().withSession("first-primary"),
      user.accountUserId,
    );
    rows = billing.orders.map((order) => ({
      key: order.orderId,
      href: order.statusHref,
      text: [
        order.title,
        labels[order.status] ?? "Status unavailable",
        day(order.createdAt),
        money(order.amountMinor) +
          (order.refundedMinor ? ` (${money(order.refundedMinor)} refunded)` : ""),
      ].join("  ·  "),
    }));
    if (!rows.length) rows = [{ key: "none", text: "You have no course orders yet." }];
    if (billing.hasMore) rows.push({ key: "more", text: "Showing your latest 50 orders." });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.billing.render", error);
    rows = [
      { key: "error", text: "Your billing history could not load.", href: "/account/billing" },
    ];
  }
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    const table = tree
      .descendants(tree.root)
      .find((node: LayoutNode) => node.name === "Data table");
    const header = table && tree.children(table).find((node) => node.text !== null);
    const record =
      table && tree.children(table).find((node) => node.name.startsWith("Record placeholder"));
    const line = record && tree.children(record).find((node) => node.text !== null);
    if (table && header && record && line)
      set(table, {
        listLayout: { grow: true },
        list: [
          { key: "header", template: header.id },
          ...rows.map((row) => ({
            key: row.key,
            template: record.id,
            bindings: {
              [record.id]: row.href ? { href: row.href, label: row.text } : {},
              [line.id]: { text: row.text },
            },
          })),
        ],
      });
    const account = tree
      .find(tree.root, "Button")
      .find((node) => tree.textIn(node)?.text === "Your account");
    const actions = account?.parent ? tree.byId.get(account.parent) : undefined;
    set(actions, {
      grow: true,
      element: (
        <div className="billingFrameActions">
          <a className="billingFrameButton" href="/account">
            Your account
          </a>
          <CreatorSubscriptionPanel />
        </div>
      ),
    });
    bindFooter(tree, set);
  });
  return <FigmaLayoutView layouts={frames} bindings={bindings} />;
}
