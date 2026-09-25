import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import CourseStudio from "./course-studio";
import { listStudioTemplates } from "../../lib/domain/studio-templates/index.js";

export default async function CourseStudioPage({ searchParams }: { searchParams: Promise<{ template?: string | string[] }> }) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const candidate = (await searchParams).template;
  const initialTemplateId = typeof candidate === "string" && listStudioTemplates({ audience: "academy" }).some(item => item.id === candidate) ? candidate : "";
  return <CourseStudio initialTemplateId={initialTemplateId} previewAvailable={config.enabled && config.publishableKey.startsWith("pk_test_")} />;
}
