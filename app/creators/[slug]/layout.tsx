import MemberDestination from "../../figma-layouts/member-destination";
import type { ReactNode } from "react";
import "./creator-films.css";
import "../creators.css";
import { AgeGateBoundary } from "../../age-gate";
import { SiteHeader } from "../../site-header";
import "../../manufacturers/[slug]/official-channel.css";
import "../../manufacturers/brand-channel-standard.css";
import "../../manufacturers/brand-channel-masthead.css";
export default function CreatorLayout({ children }: { children: ReactNode }) {
  return (
    <MemberDestination>
      <AgeGateBoundary />
      <SiteHeader />
      {children}
    </MemberDestination>
  );
}
