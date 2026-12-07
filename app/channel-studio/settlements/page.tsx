import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="creator-settlements"
      title="Creator settlements"
      list="Invoices and payouts"
      frames={["242:1629", "242:1701", "242:1757"]}
      dark
      fields={[]}
      action={null}
      rowAction="View"
      nav={[
        ["Channel Studio", "/channel-studio"],
        ["Settlements", "/channel-studio/settlements"],
      ]}
    />
  );
}
