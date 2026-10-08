import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import { TngoEnquiryForm } from "./tngo-enquiry-form";
import "./enquiry.css";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGo",
  description: "Start a conversation with TNGo about a campaign, sponsorship or brand partnership.",
  alternates: { canonical: "/advertise" },
};

export default function AdvertisePage() {
  return <><AgeGateBoundary /><SiteHeader /><main className="tngoEnquiryPage">
    <header className="tngoEnquiryHeading"><p>WORK WITH TNGO</p><h1>Start a<br /><em>conversation.</em></h1><p>Tell us about your audience, campaign and timing. Our Advertising &amp; Sponsorships team will review your enquiry.</p></header>
    <div className="tngoEnquiryLayout"><aside><h2>Your idea. Clear next steps.</h2><ol><li><strong>Tell us what you have in mind.</strong><p>Share the purpose, audience and any dates you are working towards.</p></li><li><strong>Keep your reference.</strong><p>A saved enquiry receives a reference you can use when following up.</p></li><li><strong>Agree the details together.</strong><p>An enquiry does not book a placement or commit you to a purchase.</p></li></ol><p>Your message goes to TNGo. To contact a manufacturer, use its <Link href="/brands">official channel</Link>.</p></aside><TngoEnquiryForm initialIntent="advertising" /></div>
    <footer><Link href="/">TNGo TV · Home</Link><Link href="/enquire">Creator, teaching or brand-channel enquiry →</Link><Link href="/creators">Explore creator workspaces →</Link></footer>
  </main></>;
}
