import { CommunityFrame } from "./community-frame";
import "./community.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Community profile | TNGO",
  robots: { index: false, follow: false },
};
/** The approved Community profile frame (360:4938 family) with the member's private profile. */
export default function CommunityProfilePage() {
  return <CommunityFrame />;
}
