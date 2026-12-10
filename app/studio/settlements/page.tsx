import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="settlements"
      title="Creator settlements"
      lede="Review creator revenue share invoices and trigger Stripe Connect payouts once a creator connects their payout account."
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
