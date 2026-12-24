import type { Metadata } from "next";
import { LinkCards, PhotoHero } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Contact TNGO TV",
  description: "Support, advertising, Pro Squad and partnership enquiries at TNGO TV.",
  alternates: { canonical: "/contact" },
};

const TOPICS = [
  {
    title: "Advertise",
    body: "Sponsor a match broadcast, a section of TNGO News or a spot on the homepage.",
    cta: "Advertise with us",
    href: "/enquire?intent=advertising",
    photo: { name: "contact-advertise", alt: "A shooter aims a rifle under a cloudy sky" },
  },
  {
    title: "Pro Squad",
    body: "For competitive shooters and creators. Tell us what you shoot and what you film.",
    cta: "Ask about Pro Squad",
    href: "/enquire?intent=creator",
    photo: { name: "pro-squad", alt: "Two women aim rifles during a drill" },
  },
  {
    title: "Brands",
    body: "Open an official channel for your films, product launches and manuals.",
    cta: "Start a brand channel",
    href: "/enquire?intent=brand",
    photo: { name: "contact-brands", alt: "A man in sunglasses aims a pistol outdoors" },
  },
  {
    title: "Instructors",
    body: "Build a course for TNGO Academy and teach it under your own name.",
    cta: "Teach a course",
    href: "/enquire?intent=teaching",
    photo: { name: "instructors", alt: "Two shooters fire pistols on an indoor range" },
  },
] as const;

export default function ContactPage() {
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Contact TNGO TV"
        lede="Email support for help with your account or a film. For everything else, pick the closest match below and it goes to the right person."
        aside={
          <section id="support">
            <h2>Support</h2>
            <p>
              If a film won’t play or you can’t get into your account, send us the page link and
              tell us what happened.
            </p>
            <p>
              <strong>Email: support@tngo.tv</strong>
            </p>
          </section>
        }
      />
      <section className="photoSection">
        <div className="tv-container">
          <h2>Work with us</h2>
          <LinkCards cards={TOPICS} label="Work with us" />
        </div>
      </section>
    </main>
  );
}
