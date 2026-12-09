import { requireCustomerUser } from "../../customer-auth";
import { BillingPage } from "../../billing-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Advertising | TNGO TV" };

export default async function Page() {
  await requireCustomerUser("/account/advertising");
  return (
    <BillingPage
      scope="advertising"
      title="Advertising"
      list="Invoices"
      empty="You have no advertising invoices."
      rowAction="Pay"
      nav={[
        ["Account", "/account"],
        ["Invoices", "/account/invoices"],
      ]}
    />
  );
}
