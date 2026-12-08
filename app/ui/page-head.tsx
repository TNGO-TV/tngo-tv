import type { ReactNode } from "react";
import Link from "next/link";

/** The head of a page: breadcrumbs, eyebrow, title, a short lede and optional actions. */
export function PageHead({
  crumbs,
  eyebrow,
  title,
  lede,
  children,
  narrow = false,
}: {
  crumbs?: Array<{ label: string; href?: string }>;
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  children?: ReactNode;
  narrow?: boolean;
}) {
  return (
    <section className="tv-section">
      <div className={narrow ? "tv-container tv-container--narrow" : "tv-container"}>
        {crumbs?.length ? (
          <nav aria-label="Breadcrumb">
            <ol className="tv-crumbs">
              {crumbs.map((crumb) => (
                <li key={crumb.label}>
                  {crumb.href ? (
                    <Link prefetch={false} href={crumb.href}>
                      {crumb.label}
                    </Link>
                  ) : (
                    <span aria-current="page">{crumb.label}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        {eyebrow ? <p className="tv-eyebrow">{eyebrow}</p> : null}
        <h1 className="tv-h1">{title}</h1>
        {lede ? <p className="tv-lede">{lede}</p> : null}
        {children}
      </div>
    </section>
  );
}
