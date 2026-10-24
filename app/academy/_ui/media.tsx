import { AcademyMediaImage } from "./media-image";
import Link from "next/link";

export type MediaKind = "film" | "story" | "flare";

/** Missing or wrongly shaped media is omitted instead of cropped. */
export function Media({ kind = "film", src }: { kind?: MediaKind; src?: string | null }) {
  if (!src) return null;
  return <AcademyMediaImage src={src} ratio={kind === "film" ? 16 / 9 : kind === "story" ? 9 / 16 : 4 / 5} />;
}

/** Empty catalogue positions are never rendered on the site. */
export function EmptyTiles({ count: _count }: { kind?: MediaKind; count: number }) {
  void _count;
  return null;
}

export function formatCoursePrice(course: { accessModel: "free" | "paid"; priceMinor: number | null; currency: string | null }) {
  if (course.accessModel === "free") return "Free";
  if (course.priceMinor === null || !course.currency) return null;
  // Launch: catalogue stamps USD. Never present company-book ZAR to visitors.
  const currency = course.currency.toUpperCase() === "ZAR" ? "USD" : course.currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(course.priceMinor / 100);
  } catch {
    return null;
  }
}

export type FilmTileCourse = { id: string; slug: string; title: string; coverUrl: string | null; accessModel: "free" | "paid"; priceMinor: number | null; currency: string | null };

export function CourseFilmTile({ course }: { course: FilmTileCourse }) {
  const price = formatCoursePrice(course);
  return (
    <Link className="taTile" href={`/academy/courses/${encodeURIComponent(course.slug)}`}>
      <Media src={course.coverUrl} />
      <span className="taTitle">{course.title}</span>
      {price && <span className="taMeta">{price}</span>}
    </Link>
  );
}

/** Render only courses returned by the public catalogue. */
export function CourseFilmRow({ courses, grid = false }: { courses: readonly FilmTileCourse[]; min?: number; grid?: boolean }) {
  if (!courses.length) return null;
  return (
    <div className={grid ? "taGrid" : "taRow"}>
      {courses.map((course) => <CourseFilmTile key={course.id} course={course} />)}
    </div>
  );
}

export function MediaRow({ kind, count }: { kind: "story" | "flare"; count: number }) {
  void kind;
  void count;
  return null;
}

export function TeachBand() {
  return (
    <section className="taTeach" aria-labelledby="teach-on-tngo">
      <Media />
      <div>
        <h2 id="teach-on-tngo">Teach on TNGO</h2>
        <Link className="taBtn" href="/academy/teach">Apply</Link>
      </div>
    </section>
  );
}
