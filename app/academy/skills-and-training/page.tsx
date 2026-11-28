import { AcademyChannelPage, academyChannelMetadata } from "../_ui/channel-page";

export const metadata = academyChannelMetadata("skills-and-training");
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <AcademyChannelPage slug="skills-and-training" searchParams={searchParams} />;
}
