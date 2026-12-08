import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="settlements"
      title="Creator settlements"
      list="Invoices and payouts"
      fields={[]}
      action={null}
      rowAction="Pay"
      nav={[
        ["Overview", "/studio"],
        ["Advertising", "/studio/advertising"],
      ]}
    />
  );
}
