import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { brandStudioAccessForEmail } from "../../lib/server/brand-studio";
import { requireCustomerUser } from "../customer-auth";
import { launchManufacturerChannels } from "../../lib/domain/manufacturer-channels";
import { LegacyBrandStudioFrame } from "../figma-page-frame";
import { FoundingOverview } from "./founding-overview";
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

  const founding = access.channels.filter((channel) =>
    launchManufacturerChannels.some((brand) => brand.id === channel.id),
  );
  const legacy = <LegacyBrandStudioFrame>{children}</LegacyBrandStudioFrame>;
  if (founding.length)
    return (
      <FoundingOverview
        channels={access.channels.map(({ slug, name, id }) => ({
          slug,
          name,
          founding: founding.some((channel) => channel.id === id),
        }))}
      >
        {legacy}
      </FoundingOverview>
    );
  return legacy;
}
