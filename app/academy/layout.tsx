import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import { CustomerSession } from "../account/account-panel";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { AcademySubnav } from "./academy-components";
import "./academy.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description:
    "TNGO Academy is the learning channel for responsible firearms knowledge and owner education.",
};

export default function AcademyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const content = (
    <>
      <AgeGateBoundary />
      <SiteHeader />
      <AcademySubnav />
      {children}
    </>
  );
  return config.enabled ? <CustomerSession publishableKey={config.publishableKey}>{content}</CustomerSession> : content;
}
