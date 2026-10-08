import type { ReactNode } from "react";
import { AgeGateBoundary } from "../../age-gate";
import { SiteHeader } from "../../site-header";
import { AcademySubnav } from "../../academy/academy-components";
import "../../academy/academy.css";
import "./instructor.css";
export default function InstructorLayout({ children }: { children: ReactNode }) {
 return <><AgeGateBoundary /><SiteHeader /><AcademySubnav />{children}</>;
}
