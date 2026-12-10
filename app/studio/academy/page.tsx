import { getD1 } from "../../../db";
import { StudioDirectory } from "../studio-directory";

async function countRows(sql: string): Promise<number> {
  try {
    const row = await getD1().prepare(sql).first<{ count: number }>();
    return Number(row?.count ?? 0);
  } catch {
    return 0;
  }
}

export default async function AcademyStudio() {
  const [publishedCourses, draftCourses, instructorProfiles, activeEnrolments] = await Promise.all([
    countRows(
      "SELECT COUNT(*) AS count FROM courses WHERE organization_id = 'org_tngo' AND status = 'published'",
    ),
    countRows(
      "SELECT COUNT(*) AS count FROM courses WHERE organization_id = 'org_tngo' AND status <> 'published'",
    ),
    countRows("SELECT COUNT(*) AS count FROM academy_instructor_profiles"),
    countRows("SELECT COUNT(*) AS count FROM enrolments WHERE status = 'active'"),
  ]);

  return (
    <StudioDirectory
      title="Academy"
      metrics={[
        { label: "Published courses", value: publishedCourses },
        { label: "Draft courses", value: draftCourses },
        { label: "Instructor profiles", value: instructorProfiles },
        { label: "Active enrolments", value: activeEnrolments },
      ]}
      sections={[
        { title: "Class paywalls", action: "Manage paywalls", href: "/course-studio" },
        { title: "Courses & lessons", action: "Open Course Studio", href: "/course-studio" },
        {
          title: "Instructor bookings",
          action: "Open Bookings",
          href: "/course-studio/bookings",
        },
      ]}
    />
  );
}
