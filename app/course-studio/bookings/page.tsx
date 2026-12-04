import { BillingPage } from "../../billing-page";
import type { RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/course-studio--bookings.json";
export default function Page() {
  return (
    <BillingPage
      {...{
        scope: "instructor",
        title: "Instructor bookings",
        list: "Sessions",
        frames: ["229:2110", "229:2195", "229:2264"],
        dark: true,
        fields: ["Title", "Starts", "Ends", "Price"],
        action: "Add availability",
        rowAction: "Cancel",
        nav: [
          ["Course Studio", "/course-studio"],
          ["Bookings", "/course-studio/bookings"],
        ],
      }}
      layouts={layouts as unknown as RouteLayouts}
    />
  );
}
