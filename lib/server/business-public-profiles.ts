import { getBrandPublicProfile, saveBrandPublicProfile, reviewBrandPublicProfile, getPublishedBrandProfile, getPublishedBrandArtwork } from "./brand-public-profiles";
import type { BrandStudioRole } from "./brand-studio";
export const getBusinessPublicProfile = (channelId: string) => getBrandPublicProfile(channelId, "business");
export const saveBusinessPublicProfile = (channelId: string, actor: string, request: Request, input: Parameters<typeof saveBrandPublicProfile>[3], role: BrandStudioRole = "brand_editor") => saveBrandPublicProfile(channelId, actor, request, input, role, "business");
export const reviewBusinessPublicProfile = (slug: string, actor: string, request: Request, input: Parameters<typeof reviewBrandPublicProfile>[3]) => reviewBrandPublicProfile(slug, actor, request, input, "business");
export const getPublishedBusinessArtwork = (slug: string, slot: string) => getPublishedBrandArtwork(slug, slot, "business");
/** Explicit public allowlist. Private contact routes, emails and asset handles never cross this boundary. */
export async function getPublishedBusinessProfile(slug: string) {
  const source = await getPublishedBrandProfile(slug, "business");
  if (!source) return null;
  return {
    slug: source.slug, name: source.name, description: source.description,
    channelPath: `/businesses/${encodeURIComponent(source.slug)}`,
    websiteUrl: source.websiteUrl || null,
    officialContactUrl: source.contact.officialUrl || null,
    disclosure: source.officialChannelDisclosure, relationshipDisclosure: source.relationshipDisclosure,
    hero: { image: source.hero.image, mobileImage: source.hero.mobileImage, alt: source.hero.alt },
    logo: { image: source.logo.card, alt: source.logo.alt },
    mark: { image: source.logo.compact, alt: source.logo.alt },
    services: (source.services ?? []).map(service => ({ title: service.title, description: service.description, url: service.url })),
    updates: (source.updates ?? []).map(update => ({ title: update.title, description: update.description, url: update.url, kind: update.kind })),
  };
}
