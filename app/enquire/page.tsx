import type { Metadata } from "next";
import Link from "next/link";
import { resolveTngoEnquiryRoute } from "../../lib/domain/tngo-enquiries";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import { TngoEnquiryForm } from "../advertise/tngo-enquiry-form";
import "../advertise/enquiry.css";

export const metadata: Metadata = {
  title: "Creator, teaching and brand enquiries | TNGo",
  description: "Talk to TNGo about a film, teaching idea, advertising or an official brand channel.",
  alternates: { canonical: "/enquire" },
};

export default async function EnquirePage({ searchParams }: {
  searchParams: Promise<{ intent?: string | string[] }>;
}) {
  const { intent: requestedIntent } = await searchParams;
  const intent = resolveTngoEnquiryRoute(requestedIntent)?.intent ?? "advertising";

  return <><AgeGateBoundary /><SiteHeader /><main className="tngoEnquiryPage">
    <header className="tngoEnquiryHeading"><p>WORK WITH TNGO</p><h1>Bring us<br /><em>your idea.</em></h1><p>Start a conversation about a film, teaching, advertising or your brand’s own channel. Choose the enquiry type so your consent matches the team handling it.</p></header>
    <div className="tngoEnquiryLayout"><aside><h2>Your idea. Clear next steps.</h2><ol>
      <li><strong>Tell us what you want to make.</strong><p>Share your idea, audience, relevant experience and a public viewing link if you have one.</p></li>
      <li><strong>Keep your reference.</strong><p>A saved enquiry receives a reference. It does not confirm delivery, a booking or a publishing agreement.</p></li>
      <li><strong>Agree the details together.</strong><p>Rights, commercial terms and publication need their own review. Submitting this form does not grant Studio access.</p></li>
    </ol><p>A brand-channel enquiry goes to TNGo. To contact a manufacturer about its products, use its <Link href="/brands">official channel</Link>.</p><p>Already invited? Find your existing Channel Studio or Course Studio in <Link href="/creators#studio">creator workspaces</Link>.</p></aside><TngoEnquiryForm key={intent} initialIntent={intent} allowIntentSelection /></div>
    <footer><Link href="/">TNGo TV · Home</Link><Link href="/advertise">Advertising &amp; sponsorships →</Link><Link href="/creators">Explore Creators →</Link></footer>
  </main></>;
}
