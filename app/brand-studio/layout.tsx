import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { requireCustomerUser } from "../customer-auth";
import "./brand-studio.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Channel Studio | TNGO TV",
  description:
    "Private media, appearance, team and distribution workspace for authorised TNGO channels.",
};

export default async function BrandStudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCustomerUser("/brand-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  if (!access) notFound();
  return children;
}
