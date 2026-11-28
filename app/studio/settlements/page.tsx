import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--settlements.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "settlements",
        title: "Creator settlements",
        list: "Invoices and payouts",
        frames: ["229:2556", "229:2626", "229:2680"],
        dark: true,
        fields: [],
        action: null,
        rowAction: "Pay",
        nav: [
          ["Studio", "/studio"],
          ["Advertising", "/studio/advertising"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
