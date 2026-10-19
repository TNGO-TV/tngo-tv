import { AcademyChannelView, academyChannelMetadata } from "../academy-channel-view";

export const metadata = academyChannelMetadata("skills");
export default function Page() { return <AcademyChannelView slug="skills" />; }
