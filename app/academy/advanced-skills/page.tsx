import { AcademyChannelPage, academyChannelMetadata } from "../_ui/channel-page";

export const metadata = academyChannelMetadata("advanced-skills");
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AcademyChannelPage slug="advanced-skills" searchParams={searchParams} />;
}
