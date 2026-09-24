import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { clerkConfiguration, type ClerkEnvironment } from "../../../lib/server/clerk-configuration";
import { CourseStructurePreview } from "./structure-preview";
import "./preview.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Course structure preview | TNGo", robots: { index: false, follow: false } };
export default function CoursePreviewPage() {
  const config = clerkConfiguration(env as ClerkEnvironment);
  if (!config.enabled || !config.publishableKey.startsWith("pk_test_")) notFound();
  return <CourseStructurePreview />;
}
