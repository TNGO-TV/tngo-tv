import { BillingPage } from "../../billing-page";

export const metadata = { title: "Book a session | TNGO Academy" };

export default function Page() {
  return (
    <BillingPage
      scope="availability"
      area={["Academy", "/academy"]}
      title="Book a session"
      list="Availability"
      empty="No sessions are open for booking."
      rowAction="Book"
      nav={[
        ["Academy", "/academy"],
        ["Bookings", "/account/bookings"],
      ]}
    />
  );
}
