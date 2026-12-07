import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { academyStudioAccessForIdentity } from "../../lib/server/academy-studio";
import { requireCustomerUser } from "../customer-auth";
import { CourseStudioNavigation } from "./course-studio-navigation";
import "./course-studio.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Course Studio | TNGO Academy",
  description:
    "Private curriculum, instructor review and course publishing workspace for TNGO Academy.",
};

export default async function CourseStudioLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCustomerUser("/course-studio");
  const access = await academyStudioAccessForIdentity(user.email, user.accountUserId);
  if (!access) notFound();
  return (
    <div className="acsShell">
      <CourseStudioNavigation />
      <div className="acsContent">{children}</div>
    </div>
  );
}
