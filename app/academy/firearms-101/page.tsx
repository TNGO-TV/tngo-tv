import { AcademyChannelView, academyChannelMetadata } from "../academy-channel-view";

export const metadata = academyChannelMetadata("firearms-101");
export default function Page() { return <AcademyChannelView slug="firearms-101" />; }
