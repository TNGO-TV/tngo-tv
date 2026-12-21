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
        <p>Pick the closest match and we will get it to the right person.</p>
      </header>
      <div className="contactGrid">
        <section id="support">
          <h2>Support</h2>
          <p>
            Trouble with your account, a film or using the site? Send us the page address and what
            happened.
          </p>
          <p className="contactSupportAddress">Email: support@tngo.tv</p>
        </section>
        <section>
          <h2>Advertise</h2>
          <p>Sponsor a broadcast, a news section or a homepage spot.</p>
          <Link href="/enquire?intent=advertising">Contact advertising</Link>
        </section>
        <section>
          <h2>Pro Squad</h2>
          <p>For competitors and creators. Tell us what you shoot and what you make.</p>
          <Link href="/enquire?intent=creator">Contact Pro Squad</Link>
        </section>
        <section>
          <h2>Brands and instructors</h2>
          <p>Start a brand channel, or teach a course at TNGO Academy.</p>
          <Link href="/enquire?intent=brand">Start a brand channel</Link>
          <Link href="/enquire?intent=teaching">Teach a course</Link>
        </section>
      </div>
    </main>
  );
}
