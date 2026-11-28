import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/channel-studio--settlements.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "creator-settlements",
        title: "Creator settlements",
        list: "Invoices and payouts",
        frames: ["242:1629", "242:1701", "242:1757"],
        dark: true,
        fields: [],
        action: null,
        rowAction: "View",
        nav: [
          ["Creator Studio", "/channel-studio"],
          ["Invoices", "/channel-studio/settlements"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
