import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="enquiries"
      title="Brand enquiries"
      list="Enquiries"
      frames={["229:2734", "229:2800", "229:2850"]}
      dark
      fields={[]}
      action={null}
      rowAction={null}
      nav={[
        ["Overview", "/studio"],
        ["Advertising", "/studio/advertising"],
      ]}
    />
  );
}
