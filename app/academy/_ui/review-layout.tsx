import Link from "next/link";
import { Media } from "./media";

/** Phase-one layout only: no catalogue reads, enrolment or fabricated course data. */
export function CoursePlaceholder() {
  return <div className="taRow" aria-label="Course layout"><span className="taTile" role="img" aria-label="Course cover placeholder"><Media /></span></div>;
}

export function AcademyReviewHero({ title, home = false }: { title: string; home?: boolean }) {
  return (
    <section className="taReviewHero" aria-labelledby="academy-title">
      <div className="taReviewIdentity">
        <h1 id="academy-title">{title}</h1>
        <div className="taActions">
          <a className="taBtn" href={home ? "#channels" : "#courses"}>{home ? "Browse" : "Courses"}</a>
          <Link className="taBtn isGhost" href="/academy/teach">Teach on TNGO</Link>
        </div>
      </div>
    </section>
  );
}
