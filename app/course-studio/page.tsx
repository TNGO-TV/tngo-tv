import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import CourseStudio from "./course-studio";

export default function CourseStudioPage() {
  const config = clerkConfiguration(env as ClerkEnvironment);
  return <CourseStudio previewAvailable={config.enabled && config.publishableKey.startsWith("pk_test_")} />;
}
