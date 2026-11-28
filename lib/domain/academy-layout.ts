/** The five Academy channels, in owner order (BUILD-PLAN.md, 19 Oct 2026). None is a default. */
export const academyChannels = [
  { slug: "firearms-101", name: "Firearms 101" },
  { slug: "skills-and-training", name: "Skills and Training" },
  { slug: "gunsmith", name: "Gunsmith" },
  { slug: "sport-shooting", name: "Sport Shooting" },
  { slug: "advanced-skills", name: "Advanced Skills" },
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
export const academyMediaTemplates = {
  cover: { width: 1920, height: 1080, label: "Course cover" },
  video: { width: 1920, height: 1080, label: "Trailer / lesson video" },
};
