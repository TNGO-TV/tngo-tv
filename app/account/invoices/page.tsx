import { BillingPage } from "../../billing-page";

export const metadata = { title: "Invoices | TNGO TV" };

export default function Page() {
  return (
    <BillingPage
      scope="invoices"
      title="Invoices"
      list="Invoices"
      empty="You have no invoices."
      rowAction="View"
      nav={[
        ["Account", "/account"],
        ["Bookings", "/account/bookings"],
      ]}
    />
  );
}
