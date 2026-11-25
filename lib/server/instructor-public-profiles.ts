import { getD1 } from "../../db";
import { listPublishedAcademyCoursesByInstructor } from "./academy-public";
/** Only teaching identity fields approved by the existing instructor review are public. */
export async function getPublishedInstructorProfile(slug: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 160) return null;
  const row = await getD1().prepare(`
    SELECT channel.slug, profile.display_name AS displayName, profile.headline
    FROM channels channel
    JOIN channel_studio_workspaces workspace
      ON workspace.channel_id=channel.id AND workspace.organization_id=channel.organization_id
      AND workspace.status='active'
    JOIN academy_instructor_profiles profile
      ON profile.channel_id=channel.id AND profile.organization_id=channel.organization_id
      AND profile.verification_status='verified' AND profile.status='active'
    WHERE channel.organization_id='org_tngo' AND channel.channel_type='instructor'
      AND channel.verification_status='verified' AND channel.publishing_status='active'
      AND channel.slug=?
    LIMIT 1
  `).bind(slug).first<{ slug: string; displayName: string; headline: string }>();
  if (!row) return null;
  const profilePath = `/instructors/${encodeURIComponent(row.slug)}`;
  const courses = await listPublishedAcademyCoursesByInstructor(row.slug);
  return {
    slug: row.slug, displayName: row.displayName, headline: row.headline, profilePath,
    courses: courses.map(course => ({ ...course, instructorPath: profilePath })),
  };
}
