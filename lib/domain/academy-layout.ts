/** The five Academy channels, in owner order (BUILD-PLAN.md, 19 Oct 2026). None is a default. */
export const academyChannels = [
  {
    slug: "firearms-101",
    name: "Firearms 101",
    description:
      "New to guns? Learn safe handling, storage, cleaning and how to behave on a range.",
  },
  {
    slug: "skills-and-training",
    name: "Skills and Training",
    description: "Build a better grip, control recoil and run live-fire drills against the clock.",
  },
  {
    slug: "gunsmith",
    name: "Gunsmith",
    description: "Maintain your firearms, fit a barrel and mount an optic to the right torque.",
  },
  {
    slug: "sport-shooting",
    name: "Sport Shooting",
    description:
      "Get started in precision rifle, practical pistol, 3-Gun and clays, and plan a stage.",
  },
  {
    slug: "advanced-skills",
    name: "Advanced Skills",
    description: "Call wind at long range, shoot off barricades and move between targets faster.",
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
