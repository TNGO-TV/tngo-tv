import { getBrandPublicProfile, saveBrandPublicProfile, reviewBrandPublicProfile, getPublishedBrandProfile, getPublishedBrandProfiles, getPublishedBrandArtwork } from "./brand-public-profiles";
import type { BrandStudioRole } from "./brand-studio";
export const getCreatorPublicProfile = (channelId: string) => getBrandPublicProfile(channelId, "creator");
export const saveCreatorPublicProfile = (channelId: string, actor: string, request: Request, input: Parameters<typeof saveBrandPublicProfile>[3], role: BrandStudioRole = "brand_editor") => saveBrandPublicProfile(channelId, actor, request, input, role, "creator");
export const reviewCreatorPublicProfile = (slug: string, actor: string, request: Request, input: Parameters<typeof reviewBrandPublicProfile>[3]) => reviewBrandPublicProfile(slug, actor, request, input, "creator");
export const getPublishedCreatorArtwork = (slug: string, slot: string) => getPublishedBrandArtwork(slug, slot, "creator");
/** Explicit public allowlist. Private contact routes, emails and asset handles never cross this boundary. */
export async function getPublishedCreatorProfile(slug: string) {
  const source = await getPublishedBrandProfile(slug, "creator");
  return source ? projectCreatorProfile(source) : null;
}
export async function getPublishedCreatorProfiles() {
  return (await getPublishedBrandProfiles("creator")).map(projectCreatorProfile);
}
function projectCreatorProfile(source: NonNullable<Awaited<ReturnType<typeof getPublishedBrandProfile>>>) {
  return {
    slug: source.slug, name: source.name, description: source.description,
    channelPath: `/creators/${encodeURIComponent(source.slug)}`,
    websiteUrl: source.websiteUrl || null,
    officialContactUrl: source.contact.officialUrl || null,
    disclosure: source.officialChannelDisclosure, relationshipDisclosure: source.relationshipDisclosure,
    hero: { image: source.hero.image, mobileImage: source.hero.mobileImage, alt: source.hero.alt },
    logo: { image: source.logo.card, alt: source.logo.alt },
    mark: { image: source.logo.compact, alt: source.logo.alt },
    updates: (source.updates ?? []).map(update => ({ title: update.title, description: update.description, url: update.url, kind: update.kind })),
  };
}
