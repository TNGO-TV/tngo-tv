import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { AcademySubnav } from "./academy-components";
import "./academy.css";
import "./academy-v2.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description:
    "TNGO Academy is the learning channel for responsible firearms knowledge and owner education.",
};

export default function AcademyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <AcademySubnav />
      {children}
    </>
  );
}
