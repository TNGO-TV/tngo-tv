import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      <SiteHeader />
      {children}
    </div>
  );
}
