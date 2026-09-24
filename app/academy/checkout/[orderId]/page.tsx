import type { Metadata } from "next";
import { requireCustomerUser } from "../../../customer-auth";
import { AcademyFooter } from "../../academy-components";
import { AcademyCheckoutStatus } from "./status";

type CheckoutReturnPageProps = { params: Promise<{ orderId: string }> };

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Test checkout status | TNGo Academy",
  description: "Verify a Stripe test checkout and Academy course access.",
};

export default async function AcademyCheckoutReturnPage({ params }: CheckoutReturnPageProps) {
  const { orderId } = await params;
  const returnTo = `/academy/checkout/${encodeURIComponent(orderId)}`;
  const user = await requireCustomerUser(returnTo);

  return (
    <main className="academyPage academyCheckoutPage">
      <AcademyCheckoutStatus orderId={orderId} learnerName={user.displayName} />
      <AcademyFooter />
    </main>
  );
}
