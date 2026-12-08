import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="instructor"
      title="Instructor bookings"
      list="Sessions"
      fields={["Title", "Starts", "Ends", "Price"]}
      action="Add availability"
      rowAction="Cancel"
      nav={[
        ["Course Studio", "/course-studio"],
        ["Bookings", "/course-studio/bookings"],
      ]}
    />
  );
}
