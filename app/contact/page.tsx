import type { Metadata } from "next";
import Link from "next/link";
import "./contact.css";

export const metadata: Metadata = {
  title: "Contact TNGO TV",
  description: "Support, advertising, Pro Squad and partnership enquiries at TNGO TV.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <main id="main-content" className="contactPage">
      <header>
        <h1>Contact TNGO TV</h1>
        <p>Choose the team for your enquiry.</p>
      </header>
      <div className="contactGrid">
        <section id="support">
          <h2>Support</h2>
          <p>
            Need help with your account, playback or accessibility? Include the page address and a
            description of the problem.
          </p>
          <p className="contactSupportAddress">Email: support@tngo.tv</p>
        </section>
        <section>
          <h2>Advertise</h2>
          <p>Talk to our team about advertising and sponsorships.</p>
          <Link href="/enquire?intent=advertising">Advertising enquiries →</Link>
        </section>
        <section>
          <h2>Pro Squad</h2>
          <p>Share your film, audience and creator partnership idea.</p>
          <Link href="/enquire?intent=creator">Creator enquiries →</Link>
        </section>
        <section>
          <h2>Inquiries</h2>
          <p>Connect with TNGO about an official brand channel or teaching partnership.</p>
          <Link href="/enquire?intent=brand">Brand partnerships →</Link>
          <Link href="/enquire?intent=teaching">Teaching partnerships →</Link>
        </section>
      </div>
    </main>
  );
}
