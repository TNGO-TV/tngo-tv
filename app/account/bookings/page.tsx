import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/account--bookings.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "bookings",
        title: "Bookings",
        list: "Sessions",
        frames: ["229:1575", "229:1645", "229:1699"],
        dark: false,
        fields: [],
        action: null,
        rowAction: "Cancel",
        nav: [
          ["Account", "/account"],
          ["Invoices", "/account/invoices"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
