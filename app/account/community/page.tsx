import { CommunityView } from "./community-view";
import "../../access-kit/access.css";
import "../../welcome/welcome.css";
import "./community.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Profile and verification | TNGO",
  robots: { index: false, follow: false },
};
/** The member's private profile and identity review. */
export default function CommunityProfilePage() {
  return <CommunityView />;
}
