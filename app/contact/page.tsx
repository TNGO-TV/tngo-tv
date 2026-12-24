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
    body: "Broadcasts, news and the homepage.",
    cta: "Advertise with us",
    href: "/enquire?intent=advertising",
    photo: { name: "contact-advertise", alt: "A shooter aims a rifle under a cloudy sky" },
  },
  {
    title: "Pro Squad",
    body: "For competitors and creators.",
    cta: "Join Pro Squad",
    href: "/enquire?intent=creator",
    photo: { name: "pro-squad", alt: "Two women aim rifles during a drill" },
  },
  {
    title: "Brands",
    body: "Run your official channel.",
    cta: "Start a channel",
    href: "/enquire?intent=brand",
    photo: { name: "contact-brands", alt: "A man in sunglasses aims a pistol outdoors" },
  },
  {
    title: "Instructors",
    body: "Teach at TNGO Academy.",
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
        lede="Need help, want to advertise or have a film to make? Start here."
        aside={
          <section id="support">
            <h2>Support</h2>
            <p>
              Problem with your account or a film? Send us the page link and tell us what went
              wrong.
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
