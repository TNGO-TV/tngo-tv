import { logError } from "../../lib/server/log";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { BrandChannelSwitcher } from "./brand-channel-switcher";
import "./manufacturers.css";

export const dynamic = "force-dynamic";

export default async function ManufacturerChannelsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const channels = await getVerifiedFoundingBrandChannels().catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.brands.directory", error);
    }
    return [];
  });
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <BrandChannelSwitcher
        channels={channels.map(({ slug, name, channelPath }) => ({ slug, name, channelPath }))}
      />
      {children}
    </>
  );
}
