import { AcademyMediaImage } from "./media-image";
import Link from "next/link";
import { Placecard } from "../../home-sections/placecard";
import "../../news/news-placecards.css";

export type MediaKind = "film" | "story" | "flare";

/** Missing media keeps its approved slot; incompatible originals are never cropped. */
export function Media({ kind = "film", src }: { kind?: MediaKind; src?: string | null }) {
  if (!src) return <Placecard kind={kind === "film" ? "image" : kind} className="taMedia" />;
  return (
    <AcademyMediaImage
      key={src}
      src={src}
      ratio={kind === "film" ? 16 / 9 : kind === "story" ? 9 / 16 : 4 / 5}
    />
  );
}

/** Empty catalogue slots keep Figma tile geometry, with their Figma label. No invented copy. */
export function EmptyTiles({ count, kind = "film" }: { kind?: MediaKind; count: number }) {
  if (count <= 0) return null;
  const ratio = kind === "story" ? " isStory" : kind === "flare" ? " isFlare" : "";
  return Array.from({ length: count }, (_, index) => (
    <article key={`placecard-${index}`} className="acCourseCard acPlacecard">
      <Placecard className={`taMedia${ratio}`} kind={kind === "film" ? "image" : kind} />
    </article>
  ));
}

export function formatCoursePrice(course: {
  accessModel: "free" | "paid";
  priceMinor: number | null;
  currency: string | null;
}) {
  if (course.accessModel === "free") return "Free";
  if (course.priceMinor === null || !course.currency) return null;
  const currency = course.currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
      course.priceMinor / 100,
    );
  } catch {
    return null;
  }
}

export type FilmTileCourse = {
  id: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  accessModel: "free" | "paid";
  priceMinor: number | null;
  currency: string | null;
};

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
export function CourseFilmRow({
  courses,
  min = 3,
  grid = false,
}: {
  courses: readonly FilmTileCourse[];
  min?: number;
  grid?: boolean;
}) {
  return (
    <div className={grid ? "taGrid" : "taRow"}>
      {courses.map((course) => (
        <CourseFilmTile key={course.id} course={course} />
      ))}
      <EmptyTiles count={Math.max(0, min - courses.length)} />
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
        <Link className="taBtn" href="/academy/teach">
          Apply
        </Link>
      </div>
    </section>
  );
}
