import { AgeGateBoundary } from "../age-gate";
import "./legal-redesign.css";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-tv-ink text-white">
      <AgeGateBoundary policyReadingPath />
      {children}
    </div>
  );
}
