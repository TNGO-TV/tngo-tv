import type { Metadata } from "next";
import Link from "../visitor-navigation";
import { PhotoHero } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Contact TNGO TV",
  description: "Support, advertising, Pro Squad and partnership enquiries at TNGO TV.",
  alternates: { canonical: "/contact" },
};

const TOPICS = [
  {
    cta: "Contact advertising",
    href: "/enquire?intent=advertising",
  },
  {
    cta: "Contact Pro Squad",
    href: "/enquire?intent=creator",
  },
  {
    cta: "Start a brand channel",
    href: "/enquire?intent=brand",
  },
  {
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
          <div className="photoActions">
            {TOPICS.map((topic) => (
              <Link key={topic.href} prefetch={false} href={topic.href} className="tv-btn-ghost">
                {topic.cta}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
