import type { Metadata } from "next";
import { LinkCards, Photo, PhotoHero } from "../ui/photo-page";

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
    photo: {
      name: "pro-squad",
      alt: "A competitor aims a rifle from the ground while a teammate watches through a spotting scope",
    },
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
    photo: {
      name: "instructors",
      alt: "A man aims a rifle on an outdoor range while others watch",
    },
  },
] as const;

export default function ContactPage() {
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Contact TNGO TV"
        lede="Need help with your account or a film? Email support. Want to advertise, open a channel or teach a course? Pick one below."
        media={
          <Photo
            photo={{
              name: "contact-hero",
              alt: "Two hunters with packs look out over the hills, one pointing the way",
              banner: true,
            }}
            sizes="100vw"
            eager
          />
        }
      >
        <a href="mailto:support@tngo.tv" className="tv-btn-lime">
          Email support
        </a>
        <a href="#work-with-us" className="tv-btn-ghost photoHeroSecond">
          Work with us
        </a>
      </PhotoHero>
      <section id="work-with-us" className="photoSection">
        <div className="tv-container">
          <h2>Work with us</h2>
          <LinkCards cards={TOPICS} label="Work with us" />
        </div>
      </section>
      <section id="support" className="photoSection">
        <div className="tv-container">
          <h2>Support</h2>
          <p>
            If a film won’t play or you can’t get into your account, email{" "}
            <a href="mailto:support@tngo.tv">support@tngo.tv</a>. Send us the page link and tell us
            what happened.
          </p>
        </div>
      </section>
    </main>
  );
}
