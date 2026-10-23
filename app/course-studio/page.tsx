import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import CourseStudio from "./course-studio";
import OdooCourseStudio from "./odoo-course-studio";
import { listStudioTemplates } from "../../lib/domain/studio-templates/index.js";

export default async function CourseStudioPage({ searchParams }: { searchParams: Promise<{ template?: string | string[]; course?: string | string[] }> }) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const params = await searchParams;
  const candidate = params.template;
  const initialTemplateId = typeof candidate === "string" && listStudioTemplates({ audience: "academy" }).some(item => item.id === candidate) ? candidate : "";
  const initialCourseId = typeof params.course === "string" && params.course.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/.test(params.course) ? params.course : "";
  if (!initialTemplateId && (!initialCourseId || initialCourseId.startsWith("odoo_"))) return <OdooCourseStudio initialCourseId={initialCourseId} />;
  return <CourseStudio initialTemplateId={initialTemplateId} initialCourseId={initialCourseId} previewAvailable={config.enabled && config.publishableKey.startsWith("pk_test_")} />;
}
