import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { AcademyNav } from "./_ui/academy-nav";
import "../foundations-header.css";
import "./academy.css";
import "./_ui/academy-ui.css";
import "./_ui/course-style.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Academy | TNGO TV" };

export default function AcademyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader foundations />
      <AcademyNav />
      {children}
    </>
  );
}
