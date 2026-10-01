import type { MetadataRoute } from "next";
import { getVerifiedFoundingBrandChannels } from "../lib/server/founding-brand-channels";
import { listPublishedAcademyCourseSlugs } from "../lib/server/academy-public";

export const dynamic = "force-dynamic";

// Discovery inventory only: the review build's noindex headers remain in force.
// Account, TV activation, previews and announced (unpublished) courses stay out.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [channels, courses] = await Promise.all([
    getVerifiedFoundingBrandChannels(),
    listPublishedAcademyCourseSlugs(),
  ]);
  const paths = new Set([
    "/", "/watch", "/manufacturers", "/shooting-sports", "/creators",
    "/academy", "/academy/firearms-101",
    ...channels.flatMap((channel) => [channel.channelPath, `${channel.channelPath}/library`]),
    ...courses.map((course) => `/academy/courses/${encodeURIComponent(course.slug)}`),
  ]);
  return [...paths].map((path) => ({ url: `https://tngo.tv${path}` }));
}
