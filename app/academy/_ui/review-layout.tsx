import Link from "next/link";
import "./tiles.css";

export function AcademyReviewHero({ title, home = false }: { title: string; home?: boolean }) {
  return (
    <section className="taReviewHero" aria-labelledby="academy-title">
      <div className="taReviewIdentity">
        <h1 id="academy-title">{title}</h1>
        <div className="taActions">
          {home && (
            <a className="taBtn" href="#channels">
              Browse
            </a>
          )}
          <Link className="taBtn isGhost" href="/academy/teach">
            Teach on TNGO
          </Link>
        </div>
      </div>
    </section>
  );
}
