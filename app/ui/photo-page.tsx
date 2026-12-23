import React, { type ReactNode } from "react";
import Link from "../visitor-navigation";
import "./photo-page.css";

/** A photo under public/pages, saved at 960 and 1920 pixels wide. */
export type PagePhoto = { name: string; alt: string; position?: string };

export function Photo({
  photo,
  sizes,
  eager = false,
}: {
  photo: PagePhoto;
  sizes: string;
  eager?: boolean;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/pages/${photo.name}-960.webp`}
      srcSet={`/pages/${photo.name}-960.webp 960w, /pages/${photo.name}-1920.webp 1920w`}
      sizes={sizes}
      alt={photo.alt}
      loading={eager ? undefined : "lazy"}
      fetchPriority={eager ? "high" : undefined}
      style={photo.position ? { objectPosition: photo.position } : undefined}
    />
  );
}

/** The opening of a page. With a photo, the photo fills the right side and fades into the copy
 * on the left; on a phone the whole photo comes first and the copy follows it. Each photo belongs
 * to one page, so a page without its own photo opens in type, with an optional aside. */
export function PhotoHero({
  title,
  lede,
  media,
  aside,
  before,
  children,
}: {
  title: string;
  lede: string;
  media?: ReactNode;
  aside?: ReactNode;
  before?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className={media ? "photoHero" : "photoHero photoHero--type"}>
      {media ? <div className="photoHeroMedia">{media}</div> : null}
      <div className="tv-container photoHeroInner">
        <div className="photoHeroCopy">
          {before}
          <h1>{title}</h1>
          <p>{lede}</p>
          {children ? <div className="photoHeroActions">{children}</div> : null}
        </div>
        {aside ? <div className="photoHeroAside">{aside}</div> : null}
      </div>
    </section>
  );
}

/** Short facts set as type: a lime rule, a heading and a sentence. No boxes. */
export function PointList({
  points,
  numbered = false,
  stacked = false,
}: {
  points: ReadonlyArray<{ title: string; body: string }>;
  numbered?: boolean;
  stacked?: boolean;
}) {
  const List = numbered ? "ol" : "ul";
  return (
    <List
      className={stacked ? "pointList pointList--stacked" : "pointList"}
      data-count={points.length}
    >
      {points.map((point, index) => (
        <li key={point.title}>
          {numbered ? (
            <span className="pointListNumber" aria-hidden="true">
              {index + 1}
            </span>
          ) : null}
          <h3>{point.title}</h3>
          <p>{point.body}</p>
        </li>
      ))}
    </List>
  );
}

/** Places to go next, one per row: the name, what is there, and the action. The whole row links. */
export function LinkRows({
  rows,
}: {
  rows: ReadonlyArray<{ title: string; body: string; href: string; cta: string }>;
}) {
  return (
    <ul className="linkRows">
      {rows.map((row) => (
        <li key={row.title}>
          <Link prefetch={false} href={row.href}>
            <h3>{row.title}</h3>
            <p>{row.body}</p>
            <span className="photoLink">{row.cta}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
