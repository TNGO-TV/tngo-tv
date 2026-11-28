import { AcademyChannelPage, academyChannelMetadata } from "../_ui/channel-page";

export const metadata = academyChannelMetadata("sport-shooting");
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AcademyChannelPage slug="sport-shooting" searchParams={searchParams} />;
}
