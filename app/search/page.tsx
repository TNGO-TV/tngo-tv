import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { SearchApp } from "./search-app";
import "./search.css";

export const metadata = {
  title: "Search | TNGO TV",
  robots: { index: false, follow: false },
};

export default function SearchPage() {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      <SiteHeader />
      <SearchApp />
    </div>
  );
}
