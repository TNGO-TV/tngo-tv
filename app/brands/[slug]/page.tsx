import ChannelPageShell from "../../../tv/channel-page-shell";
import ManufacturerPage, { generateMetadata } from "../../manufacturers/[slug]/page";

export const dynamic = "force-dynamic";
export { generateMetadata };

type PageProps = { params: Promise<{ slug: string }> };

export default async function BrandChannelPage(props: PageProps) {
  const { slug } = await props.params;
  return (
    <>
      <ChannelPageShell kind="brand" name={slug} description="Brand channel" assets={[]} />
      <ManufacturerPage {...props} />
    </>
  );
}
