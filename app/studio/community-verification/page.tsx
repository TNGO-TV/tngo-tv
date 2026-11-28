import { VerificationDesk } from "./verification-desk";
import "./verification-desk.css";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Member verification | TNGO Studio",
  robots: { index: false, follow: false },
};
export default function VerificationPage() {
  return (
    <main className="verificationDeskPage">
      <p className="verificationDeskEyebrow">TNGO COMMUNITY</p>
      <h1>Member verification</h1>
      <p className="verificationDeskLead">
        One review standard for the whole community. Record completed assisted identity checks and
        manage their validity.
      </p>
      <VerificationDesk />
    </main>
  );
}
