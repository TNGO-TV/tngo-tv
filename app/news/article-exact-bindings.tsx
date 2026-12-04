import type { ReactNode } from "react";
import type { NewsArticleRecord, NewsBlock } from "../../lib/domain/news";
import { heroSrcSet } from "../../lib/domain/news-image";
import {
  articleImage,
  articlePath,
  displayEditionDate,
  findSeries,
  hasNewsPhoto,
  seriesMasthead,
} from "../../lib/domain/news";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { bindFooter } from "../figma-layouts/footer";

export type ArticleFrameInput = {
  article: NewsArticleRecord;
  blocks: NewsBlock[];
  body: ReactNode;
  review?: { node: ReactNode; title: string } | null;
  related: NewsArticleRecord[];
  previewImage?: string;
};

/** /news/[slug] (page 05 News · Article): headline, byline and picture (or the brand's review
 * film), the editorial body, and More news. The headline and body grow with the article; More
 * news lists the related articles with the frame's tile. */
export function articleBindings(layouts: RouteLayouts, input: ArticleFrameInput) {
  const { article, related } = input;
  const picture = (record: NewsArticleRecord) =>
    hasNewsPhoto(record)
      ? {
          src: (record === article && input.previewImage) || articleImage(record, 1280),
          srcSet:
            record === article && input.previewImage ? undefined : heroSrcSet(record.heroImageKey!),
          sizes: "(max-width: 640px) 100vw, 70vw",
          alt: record.imageAlt || record.headline,
        }
      : undefined;
  return bindDevices(layouts, (tree, set) => {
    bindFooter(tree, set);
    const headline = tree
      .descendants(tree.root)
      .find((node) => node.text !== null && tree.base(node) === "Article headline");
    set(headline, { text: article.headline, heading: "h1", grow: true });
    const card = tree.section("Article");
    if (card) {
      if (article.blurb) set(tree.textNamed(card, "Article"), { text: article.blurb, grow: true });
      set(tree.textNamed(card, "Byline"), {
        text: `${seriesMasthead(article.series)} · ${displayEditionDate(article.editionDate)}`,
        grow: true,
      });
      const tile = tree.find(card, "Tile")[0];
      if (tile) {
        const media = tree.find(tile, "Media")[0];
        if (input.review) set(media, { element: input.review.node });
        else {
          const image = picture(article);
          if (image) set(media, { image: { ...image, priority: true } });
        }
        set(tree.textNamed(tile, "Title"), {
          text: input.review?.title ?? (article.imageAlt || article.headline),
        });
        set(tree.textNamed(tile, "Meta"), {
          text: input.review
            ? seriesMasthead(article.series)
            : article.imageCredit || seriesMasthead(article.series),
        });
      }
    }
    const body = tree.section("Article body");
    if (body) {
      set(tree.textNamed(body, "Editorial body"), {
        element: input.body,
        grow: true,
      });
    }
    const more = tree.section("More news");
    if (more && related.every((record) => record.series === article.series)) {
      set(tree.textNamed(more, "More news"), {
        text: `More from ${findSeries(article.series)?.heading ?? seriesMasthead(article.series)}`,
      });
    }
    const tile = more && tree.find(more, "Tile")[0];
    const holder = tile && tree.byId.get(tile.parent ?? "");
    if (holder && tile && related.length)
      set(holder, {
        listLayout: { direction: "column", grow: true },
        list: related.map((record) => ({
          key: record.slug,
          template: tile.id,
          bindings: Object.fromEntries([
            [tile.id, { href: articlePath(record.slug), label: record.headline }],
            ...((): Array<[string, object]> => {
              const media = tree.find(tile, "Media")[0],
                image = picture(record),
                title = tree.textNamed(tile, "Title"),
                meta = tree.textNamed(tile, "Meta");
              return [
                ...(media && image ? [[media.id, { image }] as [string, object]] : []),
                ...(title ? [[title.id, { text: record.headline }] as [string, object]] : []),
                ...(meta
                  ? [
                      [meta.id, { text: displayEditionDate(record.editionDate) }] as [
                        string,
                        object,
                      ],
                    ]
                  : []),
              ];
            })(),
          ]),
        })),
      });
  });
}
