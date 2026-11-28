import { AgeGateBoundary } from "../age-gate";
import { SearchApp } from "./search-app";
import "./search.css";
export const metadata = { title: "Search | TNGO TV", robots: { index: false, follow: false } };
export default function SearchPage() {
  return (
    <>
      <AgeGateBoundary />
      <SearchApp />
    </>
  );
}
