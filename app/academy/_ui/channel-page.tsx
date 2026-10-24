import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { academyChannelBySlug, academyChannelPath } from "../../../lib/domain/academy-layout";
import { listPublishedAcademyCourses } from "../../../lib/server/academy-source";
import { AcademyCatalogue } from "./catalogue";

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel ? { title: `${channel.name} | TNGO Academy`, alternates: { canonical: academyChannelPath(channel.slug) } } : {};
}
export async function AcademyChannelPage({ slug }: { slug: string }) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  const courses = await listPublishedAcademyCourses(channel.slug);
  return <main className="taPage acLight" data-academy="channel" data-channel={channel.slug}><h1>{channel.name}</h1><AcademyCatalogue courses={courses} channelSlug={channel.slug} /></main>;
}
