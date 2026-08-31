import { getVerifiedFoundingBrandChannels } from "../../../../../lib/server/founding-brand-channels";

export async function GET() {
  const channels = await getVerifiedFoundingBrandChannels();

  return Response.json(
    {
      channels: channels.map((channel) => ({
        slug: channel.slug,
        name: channel.name,
        description: channel.description,
        officialChannelDisclosure: channel.officialChannelDisclosure,
        channelPath: channel.channelPath,
        hero: channel.hero,
        logo: channel.logo,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}
