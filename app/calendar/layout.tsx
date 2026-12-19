import { AgeGateBoundary } from "../age-gate";

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-[#333333]">
      <AgeGateBoundary />
      {children}
    </div>
  );
}
