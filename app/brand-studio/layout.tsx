import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { requireChatGPTUser } from "../chatgpt-auth";
import "./brand-studio.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Brand Studio | TNGO TV",
  description: "Private official-channel planning and distribution workspace for verified TNGO brands.",
};

export default async function BrandStudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireChatGPTUser("/brand-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  if (!access) notFound();

  return children;
}
