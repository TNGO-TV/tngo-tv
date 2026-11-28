import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/account--advertising.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "advertising",
        title: "Advertising",
        list: "Invoices",
        frames: ["229:1753", "229:1823", "229:1877"],
        dark: false,
        fields: [],
        action: null,
        rowAction: "Pay",
        nav: [
          ["Account", "/account"],
          ["Invoices", "/account/invoices"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
