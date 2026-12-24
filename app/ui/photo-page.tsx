import React, { type ReactNode } from "react";
import Link from "../visitor-navigation";
import { CardRow } from "./card-row";
import "./photo-page.css";

/** A photo under public/pages. Every one is 16:9 and shows its whole subject, saved at the site's set
 * sizes: 1920 by 1080, plus a 960-wide copy, and 2560 by 1440 for a photo that opens a page. A frame
 * always has the photo's own shape, so nothing is ever cut off (tests/page-photos.test.mjs). */
export type PagePhoto = {
  name: string;
  alt: string;
  /** Also saved at 2560 by 1440. */
  banner?: boolean;
  /** The person stands on the left, so the words of an opening go on the right. */
  copyRight?: boolean;
};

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
      srcSet={[960, 1920, ...(photo.banner ? [2560] : [])]
        .map((width) => `/pages/${photo.name}-${width}.webp ${width}w`)
        .join(", ")}
      sizes={sizes}
      // The photo's own shape holds its place, so the page doesn't move while it loads.
      width={1920}
      height={1080}
      alt={photo.alt}
      loading={eager ? undefined : "lazy"}
      fetchPriority={eager ? "high" : undefined}
    />
  );
}

/** The opening of a page. With a photo, the whole 16:9 photo runs edge to edge behind the copy; on a
 * phone the whole photo comes first and the copy follows it. Each photo belongs to one page, so a form or install page opens in type on a light, compact ground. */
export function PhotoHero({
  title,
  lede,
  media,
  before,
  heading: Heading = "h1",
  copyRight = false,
  children,
}: {
  title: string;
  lede: string;
  media?: ReactNode;
  before?: ReactNode;
  /** The same full-width photo further down a page takes an h2. */
  heading?: "h1" | "h2";
  copyRight?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      className={["photoHero", !media && "photoHero--type", copyRight && "photoHero--right"]
        .filter(Boolean)
        .join(" ")}
    >
      {media ? <div className="photoHeroMedia">{media}</div> : null}
      <div className="tv-container photoHeroInner">
        <div className="photoHeroCopy">
          {before}
          <Heading>{title}</Heading>
          <p>{lede}</p>
          {children ? <div className="photoHeroActions">{children}</div> : null}
        </div>
      </div>
    </section>
  );
}

/** Short facts or steps set as plain type: a heading and a sentence, no rules or boxes. */
export function Facts({
  items,
  numbered = false,
  stacked = false,
}: {
  items: ReadonlyArray<{ title: string; body: string }>;
  numbered?: boolean;
  stacked?: boolean;
}) {
  const List = numbered ? "ol" : "ul";
  return (
    <List className={stacked ? "facts facts--stacked" : "facts"} data-count={items.length}>
      {items.map((item, index) => (
        <li key={item.title}>
          {numbered ? (
            <span className="factsNumber" aria-hidden="true">
              {index + 1}
            </span>
          ) : null}
          <div>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </div>
        </li>
      ))}
    </List>
  );
}

/** A full-width section: the whole photo fills one side to the edge, top to bottom, and the words take
 * the other. On a smaller screen the photo runs edge to edge above the words. */
export function PhotoSplit({
  title,
  media,
  flip = false,
  raised = false,
  headingId,
  children,
}: {
  title: string;
  media: ReactNode;
  flip?: boolean;
  raised?: boolean;
  headingId?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={["photoSplit", flip && "photoSplit--flip", raised && "photoSplit--raised"]
        .filter(Boolean)
        .join(" ")}
      aria-labelledby={headingId}
    >
      <div className="photoSplitMedia">{media}</div>
      <div className="photoSplitCopy">
        <h2 id={headingId}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export type LinkCard = {
  title: string;
  body: string;
  href: string;
  cta: string;
  photo: PagePhoto;
};

/** One row of photo cards, each with its button. On a phone the row is swiped. */
export function LinkCards({ cards, label }: { cards: readonly LinkCard[]; label: string }) {
  return (
    <CardRow label={label} columns={cards.length}>
      {cards.map((card) => (
        <li key={card.title}>
          <Link prefetch={false} href={card.href} className="photoCard">
            <span className="photoCardMedia">
              <Photo photo={card.photo} sizes="(min-width: 900px) 33vw, 100vw" />
            </span>
            <h3>{card.title}</h3>
            <p>{card.body}</p>
            <span className="tv-btn-ghost photoCardButton">{card.cta}</span>
          </Link>
        </li>
      ))}
    </CardRow>
  );
}
