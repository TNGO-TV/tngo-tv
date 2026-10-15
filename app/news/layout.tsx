import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import "../public-frame.css";
import "./news.css";

export const dynamic = "force-dynamic";

export default function NewsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <div className="frameAccent" aria-hidden="true" />
      {children}
    </>
  );
}
