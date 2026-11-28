import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--advertising.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "advertising-studio",
        title: "Advertising",
        list: "Invoices",
        frames: ["229:2333", "229:2418", "229:2487"],
        dark: true,
        fields: ["Account", "Title", "Creator", "Price"],
        action: "Create invoice",
        rowAction: "View",
        nav: [
          ["Studio", "/studio"],
          ["Settlements", "/studio/settlements"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
