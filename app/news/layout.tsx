import { AgeGateBoundary } from "../age-gate";
import { EditorialTvNavigation } from "../editorial/tv-navigation";

export default function NewsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div id="ed-surface" className="min-h-screen bg-white text-[#333333]">
      <AgeGateBoundary />
      {children}
      <EditorialTvNavigation />
    </div>
  );
}
