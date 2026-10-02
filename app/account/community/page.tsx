import { SiteHeader } from "../../site-header";
import { CommunityProfileForm } from "./profile-form";
import { CommunityVerificationPanel } from "./verification-panel";
import "./community.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Community profile | TNGO", robots: { index: false, follow: false } };
export default function CommunityProfilePage() {
  return <><SiteHeader /><main className="communityProfilePage">
    <a className="communityBack" href="/account">← Your account</a>
    <p className="communityEyebrow">YOUR TNGO COMMUNITY</p>
    <h1>Start with what connects you.</h1>
    <p className="communityLead">Choose a display name and the interests you want to explore.</p>
    <CommunityProfileForm />
    <CommunityVerificationPanel />
  </main></>;
}
