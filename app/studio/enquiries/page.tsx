import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="enquiries"
      title="Brand enquiries"
      list="Enquiries"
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
