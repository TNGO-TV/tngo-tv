import { AgeGateBoundary } from "../age-gate";

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      {children}
    </div>
  );
}
