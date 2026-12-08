import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="advertising-studio"
      title="Advertising"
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
