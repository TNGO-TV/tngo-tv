import ChannelPageShell from "../../../tv/channel-page-shell";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export default async function ViewerPage({ params }: PageProps) {
  const { slug } = await params;
  return <ChannelPageShell kind="viewer" name={slug} description="Viewer page" assets={[]} />;
}
