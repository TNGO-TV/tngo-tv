import { BillingPage } from "../../billing-page";

export default function Page() {
  return (
    <BillingPage
      studioWorkspace
      scope="enquiries"
      title="TNGO TV enquiries"
      lede="Incoming messages submitted through tngo.tv/enquire across advertising, brand, creator, and general desks."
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
