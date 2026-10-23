import Link from "next/link";

export type MediaKind = "film" | "story" | "flare";

const kindClass: Record<MediaKind, string> = { film: "taMedia", story: "taMedia isStory", flare: "taMedia isFlare" };

/** A media frame at the TNGO standard size. With no source it is an empty tile of the same size. */
export function Media({ kind = "film", src }: { kind?: MediaKind; src?: string | null }) {
  return (
    <span className={kindClass[kind]} aria-hidden={src ? undefined : true}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src && <img src={src} alt="" loading="lazy" />}
    </span>
  );
}

/** Empty catalogue positions are never rendered on the site. */
export function EmptyTiles({ count: _count }: { kind?: MediaKind; count: number }) {
  void _count;
  return null;
}

export function formatCoursePrice(course: { accessModel: "free" | "paid"; priceMinor: number | null; currency: string | null }) {
  if (course.accessModel === "free") return "Free";
  if (course.priceMinor === null || !course.currency) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: course.currency.toUpperCase() }).format(course.priceMinor / 100);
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
