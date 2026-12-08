import { BillingPage } from "../../billing-page";

export const metadata = { title: "Advertising | TNGO TV" };

export default function Page() {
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
