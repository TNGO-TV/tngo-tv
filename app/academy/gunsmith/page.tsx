import { AcademyChannelView, academyChannelMetadata } from "../academy-channel-view";

export const metadata = academyChannelMetadata("gunsmith");
export default function Page() { return <AcademyChannelView slug="gunsmith" />; }
