import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { BrandChannelSwitcher } from "./brand-channel-switcher";
import "./manufacturers.css";

export const dynamic = "force-dynamic";

export default async function ManufacturerChannelsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const channels = await getVerifiedFoundingBrandChannels().catch(() => []);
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
