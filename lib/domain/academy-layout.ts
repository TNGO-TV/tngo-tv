/** The five Academy channels, in owner order (BUILD-PLAN.md, 19 Oct 2026). None is a default. */
export const academyChannels = [
  {
    slug: "firearms-101",
    name: "Firearms 101",
    description:
      "Safe handling, storage, cleaning, range etiquette, and responsible ownership foundations.",
  },
  {
    slug: "skills-and-training",
    name: "Skills and Training",
    description:
      "Structured live-fire benchmarks, grip mechanics, recoil management, and timed drills.",
  },
  {
    slug: "gunsmith",
    name: "Gunsmith",
    description:
      "Armorer maintenance, barrel fitting, optic mounting, torque specs, and bench craft.",
  },
  {
    slug: "sport-shooting",
    name: "Sport Shooting",
    description:
      "Precision rifle, practical pistol, 3-Gun, clay disciplines, and match stage strategy.",
  },
  {
    slug: "advanced-skills",
    name: "Advanced Skills",
    description:
      "Long-range wind calls, positional barricades, movement mechanics, and high-speed transitions.",
  },
] as const;
export type AcademyChannelSlug = (typeof academyChannels)[number]["slug"];
/** Kept for existing callers (banners, studio). Same list as academyChannels. */
export const academySubjects = academyChannels;
export function academyChannelBySlug(slug: string) {
  return academyChannels.find((channel) => channel.slug === slug) ?? null;
}
export function academyChannelPath(slug: string) {
  return `/academy/${slug}`;
}
export const academyBannerSlots = [
  { id: "academy_feature", label: "Academy · feature banner", width: 1600, height: 500 },
  { id: "academy_sponsor", label: "Academy · advertising banner", width: 1600, height: 400 },
  ...academyChannels.map((s) => ({
    id: `${s.slug}_feature`,
    label: `${s.name} · feature banner`,
    width: 1600,
    height: 500,
  })),
];
