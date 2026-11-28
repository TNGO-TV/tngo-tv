import { AcademyChannelPage, academyChannelMetadata } from "../_ui/channel-page";

export const metadata = academyChannelMetadata("firearms-101");
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AcademyChannelPage slug="firearms-101" searchParams={searchParams} />;
}
