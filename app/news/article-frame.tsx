import { PublicAnchor } from "../figma-layouts/visitor-navigation";
import { logError } from "../../lib/server/log";
import { spotlightMedia } from "../../lib/server/news-spotlight";
import { getPublicWatchFilm } from "../../lib/server/public-watch-film";
import { publicNewsArticle } from "../../lib/server/home-news";
import { relatedNews } from "../../lib/server/news";
import {
  parseBody,
  findSeries,
  canonicalArticleUrl,
  type NewsArticleRecord,
} from "../../lib/domain/news";
import { NewsStoryBody, SponsorLockup, NEWS_MORE_CARDS } from "./news-ui";
import { FlipArticle } from "./flip-article";
import { FilmPlayer } from "../watch/film-player";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/news--_slug.json";
import { articleBindings } from "./article-exact-bindings";

export async function ArticleFrame({
  article,
  preview = false,
}: {
  article: NewsArticleRecord;
  preview?: boolean;
}) {
  const [spotlight, articles] = await Promise.all([
    spotlightMedia(article).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.spotlight", error);
      }
      return undefined;
    }),
    relatedNews(article, NEWS_MORE_CARDS).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.related", error);
      }
      return [];
    }),
  ]);
  const related = articles.filter(publicNewsArticle);
  const blocks = parseBody(article.bodyJson).map((block) => {
    if (
      preview &&
      block.type === "image" &&
      block.src.startsWith("/news/body-images/" + article.slug + "/")
    ) {
      return {
        ...block,
        src:
          "/api/studio/news/photo?slug=" +
          encodeURIComponent(article.slug) +
          "&body=" +
          encodeURIComponent(block.src.split("/").at(-1)!),
      };
    }
    return block;
  });
  const films = Object.fromEntries(
    await Promise.all(
      [...new Set(blocks.flatMap((b) => (b.type === "film" ? [b.id] : [])))].map(async (id) => {
        const film = await getPublicWatchFilm(id);
        return [
          id,
          film && (
            <FilmPlayer
              title={film.title}
              endpoint={
                film.playbackEndpoint ??
                `/api/v1/official-channel-media/${encodeURIComponent(id)}/playback`
              }
              captionsEndpoint={film.captionsEndpoint}
            />
          ),
        ];
      }),
    ),
  );
  const review = spotlight?.review;
  // Brand Spotlight extras (review film page, Stories, Flares, brand channel) follow the body.
  const body = (
    <div className="figmaProse">
      {findSeries(article.series)?.sponsor && (
        <SponsorLockup sponsor={findSeries(article.series)!.sponsor!} />
      )}
      <NewsStoryBody blocks={blocks} films={films} />

      {spotlight?.brandHref && (
        <p className="figmaProseLinks">
          {review && (
            <PublicAnchor href={`/watch/films/${encodeURIComponent(review.id)}`}>
              Review film
            </PublicAnchor>
          )}
          <PublicAnchor href={spotlight.brandHref}>Brand channel</PublicAnchor>
        </p>
      )}
    </div>
  );
  const frames = layouts as unknown as RouteLayouts;
  return (
    <>
      <FigmaLayoutView
        layouts={frames}
        bindings={articleBindings(frames, {
          article,
          blocks,
          body,
          related,
          share: <FlipArticle title={article.headline} url={canonicalArticleUrl(article.slug)} />,
          previewImage: preview
            ? "/api/studio/news/photo?slug=" + encodeURIComponent(article.slug)
            : undefined,
          review: review
            ? {
                title: review.title,
                node: (
                  <FilmPlayer
                    title={review.title}
                    endpoint={
                      review.playbackEndpoint ??
                      `/api/v1/official-channel-media/${encodeURIComponent(review.id)}/playback`
                    }
                    captionsEndpoint={review.captionsEndpoint}
                  />
                ),
              }
            : null,
        })}
      />
    </>
  );
}
