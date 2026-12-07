import type { Metadata } from "next";
import { logError } from "../../lib/server/log";
import { listPublishedAcademyCourses } from "../../lib/server/academy-source";
import { listActiveAcademyBanners } from "../../lib/server/academy-banners";
import { AcademyHomeView } from "./academy-home-view";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  alternates: { canonical: "/academy" },
};

export default async function AcademyHomePage() {
  const [courses, banners] = await Promise.all([
    listPublishedAcademyCourses(),
    listActiveAcademyBanners().catch((error) => {
      logError("public.academy.banners", error);
      return [];
    }),
  ]);
  return <AcademyHomeView courses={courses} banners={banners} />;
}
