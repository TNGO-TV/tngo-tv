import { notFound, redirect } from "next/navigation";
import { requireCustomerUser } from "../customer-auth";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
export const dynamic = "force-dynamic";
export const metadata = { title: "Creator Studio | TNGO TV" };
/** Creator entry reuses the existing authorized upload/review/manage workspace. */
export default async function CreatorStudio({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const user = await requireCustomerUser("/creator-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  const requested = (await searchParams).channel;
  const channel = access?.channels.find(
    (item) => item.channelType === "creator" && (!requested || item.slug === requested),
  );
  if (!channel) notFound();
  redirect(`/brand-studio?channel=${encodeURIComponent(channel.slug)}#content`);
}
