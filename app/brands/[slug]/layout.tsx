import { notFound } from "next/navigation";
import { getVerifiedBrandChannel } from "../../../lib/server/founding-brand-channels";

// Resolve publication before the page's loading boundary can commit a 200 response.
export default async function BrandChannelLayout({
  children,
  params,
}: Readonly<{ children: React.ReactNode; params: Promise<{ slug: string }> }>) {
  if (!(await getVerifiedBrandChannel((await params).slug))) notFound();
  return children;
}
