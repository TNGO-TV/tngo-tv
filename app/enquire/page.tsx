import type { Metadata } from "next";
import { resolveTngoEnquiryRoute } from "../../lib/domain/tngo-enquiries";
import { AgeGateBoundary } from "../age-gate";
import { EnquireFrame } from "./enquire-frame";
import "./enquire.css";

export const metadata: Metadata = {
  title: "Creator, teaching and brand enquiries | TNGO TV",
  description:
    "Talk to TNGO TV about a film, teaching idea, advertising or an official brand channel.",
  alternates: { canonical: "/enquire" },
};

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
      <EnquireFrame key={intent} initialIntent={intent} />
    </>
  );
}
