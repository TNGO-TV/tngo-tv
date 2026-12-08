import { StudioDirectory } from "../studio-directory";

export default function AcademyStudio() {
  return (
    <StudioDirectory
      title="Academy"
      sections={[
        { title: "Class paywalls", action: "Manage paywalls", href: "/course-studio" },
        { title: "Courses & lessons", action: "Open Course Studio", href: "/course-studio" },
      ]}
    />
  );
}
