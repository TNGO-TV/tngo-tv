import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { EditorialTvNavigation } from "../editorial/tv-navigation";

export default function NewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="ed-surface" className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      <SiteHeader />
      {children}
      <EditorialTvNavigation />
    </div>
  );
}
