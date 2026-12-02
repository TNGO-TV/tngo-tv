import { getD1 } from "../../db";
export type PublishedAcademyCourse = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  level: string;
  accessModel: "free" | "paid";
  priceMinor: number | null;
  currency: string | null;
  estimatedDurationMinutes: number | null;
  lessonCount: number;
  instructorName: string | null;
  instructorPath?: string | null;
  academyChannelName: string;
  academyChannelSlug: string;
  coverUrl: string | null;
  testCheckoutAvailable: boolean;
};

export type PublishedAcademyCourseDetail = PublishedAcademyCourse & {
  faq?: Array<{ question: string; answer: string }>;
  reviews?: Array<{ id: string; rating: number; feedback: string; author: string }>;
  downloadCount?: number;
  outcomes: string[];
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  hasTrailer: boolean;
  modules: Array<{
    id: string;
    title: string;
    summary: string;
    position: number;
    lessons: Array<{
      id: string;
      slug: string;
      title: string;
      description: string;
      lessonType: string;
      h5p?: boolean;
      durationMs: number | null;
      previewAvailable: boolean;
      isIntro?: boolean;
      requiresSignIn?: boolean;
      position: number;
    }>;
  }>;
};

export type OpenAcademyOpportunity = {
  id: string;
  title: string;
  description: string;
  opportunityType: string;
  placementKey: string;
  status: string;
};

export type LearnerAcademyCourse = PublishedAcademyCourse & {
  enrollmentId: string;
  enrollmentStatus: string;
  progressPercent: number;
  enrolledAt: string;
};

export async function listOpenAcademyOpportunities(channelSlug?: string) {
  const filter = channelSlug ? " AND channel.slug = ?" : "";
  const result = await getD1()
    .prepare(
      `
      SELECT opportunity.id, opportunity.title, opportunity.description,
             opportunity.opportunity_type AS opportunityType,
             opportunity.placement_key AS placementKey, opportunity.status
      FROM academy_marketing_opportunities opportunity
      LEFT JOIN channels channel
        ON channel.id = opportunity.academy_channel_id
       AND channel.organization_id = opportunity.organization_id
      WHERE opportunity.organization_id = 'org_tngo'
        AND opportunity.status = 'open'${filter}
      ORDER BY opportunity.created_at ASC, opportunity.title ASC
      LIMIT 20
    `,
    )
    .bind(...(channelSlug ? [channelSlug] : []))
    .all<OpenAcademyOpportunity>();
  return result.results;
}

export {
  listPublishedAcademyCourses,
  getPublishedAcademyCourse,
  getLearnerAcademyLibrary,
} from "./academy-source";
import { listD1PublishedCourses } from "./academy-d1";
export async function listPublishedAcademyCourseSlugs() {
  return (await listD1PublishedCourses()).map((c) => ({ slug: c.slug }));
}
/** Courses of a publicly listed instructor only: suspended or unverified instructors list nothing. */
export async function listPublishedAcademyCoursesByInstructor(instructorSlug: string) {
  const rows = await getD1()
    .prepare(
      `SELECT c.id FROM courses c
  JOIN channels ch ON ch.id=c.instructor_user_id AND ch.organization_id=c.organization_id
  JOIN channel_studio_workspaces workspace ON workspace.channel_id=ch.id AND workspace.organization_id=ch.organization_id AND workspace.status='active'
  JOIN academy_instructor_profiles profile ON profile.channel_id=ch.id AND profile.organization_id=ch.organization_id AND profile.verification_status='verified' AND profile.status='active'
  WHERE ch.slug=? AND ch.channel_type='instructor' AND ch.verification_status='verified' AND ch.publishing_status='active'
   AND c.organization_id='org_tngo' AND c.status='published'`,
    )
    .bind(instructorSlug)
    .all<{ id: string }>();
  const ids = new Set(rows.results.map((r) => r.id));
  return (await listD1PublishedCourses()).filter((c) => ids.has(c.id));
}
