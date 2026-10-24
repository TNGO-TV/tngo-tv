import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Course preview | TNGO", robots: { index: false, follow: false } };

export default function CoursePreviewPage() {
  notFound();
}
