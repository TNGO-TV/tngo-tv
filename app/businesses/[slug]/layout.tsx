import type { ReactNode } from "react";
import { AgeGateBoundary } from "../../age-gate";
import { SiteHeader } from "../../site-header";
import "../../public-frame.css";

export default function BusinessLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <div className="frameAccent" aria-hidden="true" />
      {children}
    </>
  );
}
