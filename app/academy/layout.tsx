import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { AcademyNav } from "./_ui/academy-nav";
import "./academy.css";
import "./_ui/academy-ui.css";
import "./_ui/course-style.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Academy | TNGO TV" };

export default function AcademyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <AgeGateBoundary />
      <AcademyNav />
      {children}
    </>
  );
}
