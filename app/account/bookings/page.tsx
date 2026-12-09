import { requireCustomerUser } from "../../customer-auth";
import { BillingPage } from "../../billing-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bookings | TNGO TV" };

export default async function Page() {
  await requireCustomerUser("/account/bookings");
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
