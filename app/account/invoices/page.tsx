import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/account--invoices.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "invoices",
        title: "Invoices",
        list: "Invoices",
        frames: ["229:1931", "229:2001", "229:2055"],
        dark: false,
        fields: [],
        action: null,
        rowAction: "View",
        nav: [
          ["Account", "/account"],
          ["Bookings", "/account/bookings"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
