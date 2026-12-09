import { requireCustomerUser } from "../../customer-auth";
import { BillingPage } from "../../billing-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoices | TNGO TV" };

export default async function Page() {
  await requireCustomerUser("/account/invoices");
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
