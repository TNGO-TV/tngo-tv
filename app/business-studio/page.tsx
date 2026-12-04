import { notFound, redirect } from "next/navigation";
import { requireCustomerUser } from "../customer-auth";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
export const dynamic = "force-dynamic";
export const metadata = { title: "Business Studio | TNGO TV" };
export default async function BusinessStudio({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string }>;
}) {
  const user = await requireCustomerUser("/business-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  const requested = (await searchParams).channel;
  const channel = access?.channels.find(
    (item) => item.channelType === "business" && (!requested || requested === item.slug),
  );
  if (!channel) notFound();
  redirect(`/brand-studio?channel=${encodeURIComponent(channel.slug)}#content`);
}
