import type { ReactNode } from "react";
import "../creators.css";
import { AgeGateBoundary } from "../../age-gate";
import "../../manufacturers/[slug]/official-channel.css";
import "../../manufacturers/brand-channel-standard.css";
import "../../manufacturers/brand-channel-masthead.css";
export default function CreatorLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      {children}
    </>
  );
}
