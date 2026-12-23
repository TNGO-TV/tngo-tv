import type { Metadata } from "next";
import { LinkRows, PhotoHero } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Contact TNGO TV",
  description: "Support, advertising, Pro Squad and partnership enquiries at TNGO TV.",
  alternates: { canonical: "/contact" },
};

const TOPICS = [
  {
    title: "Advertise",
    body: "Sponsor a broadcast, a news section or a homepage spot.",
    cta: "Contact advertising",
    href: "/enquire?intent=advertising",
  },
  {
    title: "Pro Squad",
    body: "For competitors and creators. Tell us what you shoot and what you make.",
    cta: "Contact Pro Squad",
    href: "/enquire?intent=creator",
  },
  {
    title: "Brands",
    body: "Run an official channel for your films, launches and products.",
    cta: "Start a brand channel",
    href: "/enquire?intent=brand",
  },
  {
    title: "Instructors",
    body: "Teach a course at TNGO Academy.",
    cta: "Teach a course",
    href: "/enquire?intent=teaching",
  },
] as const;

export default function ContactPage() {
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Contact TNGO TV"
        lede="Pick the closest match and we will get it to the right person."
        aside={
          <section id="support">
            <h2>Support</h2>
            <p>
              Trouble with your account, a film or using the site? Send us the page address and what
              happened.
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
          <LinkRows rows={TOPICS} />
        </div>
      </section>
    </main>
  );
}
