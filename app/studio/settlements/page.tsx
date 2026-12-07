import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="settlements"
      title="Creator settlements"
      list="Invoices and payouts"
      frames={["229:2556", "229:2626", "229:2680"]}
      dark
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
