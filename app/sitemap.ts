import { publicSectionLink } from "../lib/domain/section-urls";
import type { MetadataRoute } from "next";
import { getVerifiedFoundingBrandChannels } from "../lib/server/founding-brand-channels";
import { listPublishedAcademyCourseSlugs } from "../lib/server/academy-public";
import { listNewsSlugs } from "../lib/server/news";

export const dynamic = "force-dynamic";

// Discovery inventory only: the review build's noindex headers remain in force.
// Account, TV activation, previews and announced (unpublished) courses stay out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [channels, courses, news] = await Promise.all([
    getVerifiedFoundingBrandChannels(),
    listPublishedAcademyCourseSlugs(),
    listNewsSlugs().catch(() => [] as string[]),
  ]);
  const paths = new Set([
    "/",
    "/watch",
    "/brands",
    "/shooting-sports",
    "/creators",
    "/academy",
    "/academy/firearms-101",
    "/academy/skills-and-training",
    "/academy/sport-shooting",
    "/academy/gunsmith",
    "/academy/advanced-skills",
    "/academy/teach",
    "/news",
    ...channels.flatMap((channel) => [channel.channelPath, `${channel.channelPath}/library`]),
    ...courses.map((course) => `/academy/courses/${encodeURIComponent(course.slug)}`),
    ...news.map((slug) => `/news/${encodeURIComponent(slug)}`),
  ]);
  return [...paths].map((path) => ({ url: publicSectionLink(path, new URL("https://tngo.tv")) }));
}
