import type { PagePhoto } from "../../ui/photo-page";

const PHOTOS: Record<string, PagePhoto> = {
  "firearms-101": {
    name: "firearms-101",
    alt: "A black pistol stands in front of a rusted steel wall",
  },
  "skills-and-training": {
    name: "skills-and-training",
    alt: "A student in ear protection fires a pistol at colored targets on an outdoor range",
    copyRight: true,
  },
  gunsmith: { name: "gunsmith", alt: "Hands take a pistol apart on a bench, its parts laid out" },
  "sport-shooting": {
    name: "sport-shooting",
    alt: "A shooter aims a scoped rifle over a tractor tire",
    copyRight: true,
  },
  "advanced-skills": {
    name: "advanced-skills",
    alt: "A shooter braces a pistol on a barricade during a drill",
  },
};

/** TNGO's own photo for an Academy channel, used until Studio publishes a banner for it. */
export function academyChannelPhoto(slug: string): PagePhoto {
  return PHOTOS[slug] ?? PHOTOS["skills-and-training"];
}
