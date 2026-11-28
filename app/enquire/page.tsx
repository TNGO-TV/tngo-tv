import type { Metadata } from "next";
import { resolveTngoEnquiryRoute } from "../../lib/domain/tngo-enquiries";
import { AgeGateBoundary } from "../age-gate";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/enquire.json";
import { EnquireFrame } from "./enquire-frame";
import "./enquire.css";

export const metadata: Metadata = {
  title: "Creator, teaching and brand enquiries | TNGo",
  description:
    "Talk to TNGo about a film, teaching idea, advertising or an official brand channel.",
  alternates: { canonical: "/enquire" },
};

/** The approved Enquire frame (356:1302 family) with the live enquiry form. */
export default async function EnquirePage({
  searchParams,
}: {
  searchParams: Promise<{ intent?: string | string[] }>;
}) {
  const { intent: requestedIntent } = await searchParams;
  const intent = resolveTngoEnquiryRoute(requestedIntent)?.intent ?? "advertising";
  return (
    <>
      <AgeGateBoundary />
      <EnquireFrame
        key={intent}
        layouts={layouts as unknown as RouteLayouts}
        initialIntent={intent}
      />
    </>
  );
}
