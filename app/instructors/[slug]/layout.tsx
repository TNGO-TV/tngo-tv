import type { ReactNode } from "react";
import { AgeGateBoundary } from "../../age-gate";
import { SiteHeader } from "../../site-header";
import { AcademyNav } from "../../academy/_ui/academy-nav";
import "../../academy/academy.css";
import "../../academy/_ui/academy-ui.css";
import "./instructor.css";
export default function InstructorLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <AcademyNav />
      {children}
    </>
  );
}
