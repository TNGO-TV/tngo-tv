import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/instructors--book.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "availability",
        title: "Book a session",
        list: "Availability",
        frames: ["229:1397", "229:1467", "229:1521"],
        dark: false,
        fields: [],
        action: null,
        rowAction: "Book",
        nav: [
          ["Instructors", "/academy"],
          ["Bookings", "/account/bookings"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
