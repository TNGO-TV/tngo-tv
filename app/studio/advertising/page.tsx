import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="advertising-studio"
      title="Advertising"
      lede="Create a hosted Stripe advertising invoice for a sponsor or partner account. Issued and paid invoices appear below."
      list="Invoices"
      fields={["Account", "Title", "Creator", "Price"]}
      action="Create invoice"
      rowAction="View"
      nav={[
        ["Overview", "/studio"],
        ["Settlements", "/studio/settlements"],
      ]}
    />
  );
}
