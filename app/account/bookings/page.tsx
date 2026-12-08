import { BillingPage } from "../../billing-page";

export const metadata = { title: "Bookings | TNGO TV" };

export default function Page() {
  return (
    <BillingPage
      scope="bookings"
      title="Bookings"
      list="Sessions"
      empty="You have no booked sessions."
      rowAction="Cancel"
      nav={[
        ["Account", "/account"],
        ["Invoices", "/account/invoices"],
      ]}
    />
  );
}
