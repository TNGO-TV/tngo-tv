import type { PagePhoto } from "../../ui/photo-page";

const PHOTOS: Record<string, PagePhoto> = {
  "firearms-101": {
    name: "firearms-101",
    alt: "A pistol taken apart for cleaning on a wooden bench",
  },
  "skills-and-training": {
    name: "skills-and-training",
    alt: "An instructor and a student talk at an indoor range",
  },
  gunsmith: { name: "gunsmith", alt: "A gunsmith works on a rifle held in a bench vise" },
  "sport-shooting": {
    name: "sport-shooting",
    alt: "A shooter follows a clay target at a range",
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
