import { notFound } from "next/navigation";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { requireCustomerUser } from "../customer-auth";

// Compatibility entry only. Channel Studio remains the sole workspace implementation.
export async function GET(request: Request) {
  const user = await requireCustomerUser("/channel-studio");
  const access = await brandStudioAccessForEmail(user.email, user.accountUserId);
  if (!access) notFound();
  const channels = new URL(request.url).searchParams.getAll("channel");
  const channel = channels[0];
  if (
    channels.length > 1 ||
    (channel !== undefined && !access.channels.some((item) => item.slug === channel))
  )
    notFound();
  const destination = new URL("/channel-studio", request.url);
  if (channel) destination.searchParams.set("channel", channel);
  return new Response(null, {
    status: 307,
    headers: { location: destination.toString(), "cache-control": "private, no-store" },
  });
}
