import ChannelPageShell from "../../../tv/channel-page-shell";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export default async function CreatorChannelPage({ params }: PageProps) {
  const { slug } = await params;
  return <ChannelPageShell kind="creator" name={slug} description="Creator channel" assets={[]} />;
}
