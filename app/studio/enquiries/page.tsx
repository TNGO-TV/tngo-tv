import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/studio--enquiries.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "enquiries",
        title: "Enquiries",
        list: "Enquiries",
        frames: ["229:2734", "229:2800", "229:2850"],
        dark: true,
        fields: [],
        action: null,
        rowAction: null,
        nav: [
          ["Studio", "/studio"],
          ["Advertising", "/studio/advertising"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
