import { notFound, redirect } from "next/navigation";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { requireCustomerUser } from "../customer-auth";

export const dynamic = "force-dynamic";

// Compatibility entry only. Channel Studio remains the sole workspace implementation.
export default async function BrandStudioEntry({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string | string[] }>;
}) {
  const user = await requireCustomerUser("/channel-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  if (!access) notFound();
  const { channel } = await searchParams;
  if (
    channel !== undefined &&
    (typeof channel !== "string" || !access.channels.some((item) => item.slug === channel))
  )
    notFound();
  redirect("/channel-studio" + (channel ? "?channel=" + encodeURIComponent(channel) : ""));
}
