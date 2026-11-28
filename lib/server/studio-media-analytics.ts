import { logError } from "./log";
export type StudioAnalyticsConfig = { projectId?: string; personalApiKey?: string };
export type StudioMediaViews = { available: boolean; counts: Map<string, number> };
export interface StudioMediaAnalytics {
  views(channelSlug: string, mediaIds: readonly string[]): Promise<StudioMediaViews>;
}
/** Query the existing anonymous film_play_started events on the approved US cloud. */
export function createStudioMediaAnalytics(
  config: StudioAnalyticsConfig,
  fetcher: typeof fetch = fetch,
): StudioMediaAnalytics {
  return {
    async views(channelSlug, mediaIds) {
      const unavailable = { available: false, counts: new Map<string, number>() };
      if (!config.personalApiKey || !/^\d+$/.test(config.projectId ?? "") || !mediaIds.length)
        return unavailable;
      try {
        const response = await fetcher(
          `https://us.posthog.com/api/projects/${config.projectId}/query/`,
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${config.personalApiKey}`,
              "content-type": "application/json",
            },
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              query: {
                kind: "HogQLQuery",
                query:
                  "SELECT properties.film_id, count() FROM events WHERE event = 'film_play_started' AND properties.brand_slug = {channel_slug} GROUP BY properties.film_id LIMIT 200",
                values: { channel_slug: channelSlug },
              },
            }),
          },
        );
        if (!response.ok) return unavailable;
        const body = (await response.json()) as { results?: unknown };
        if (!Array.isArray(body.results)) return unavailable;
        const allowed = new Set(mediaIds);
        const counts = new Map<string, number>();
        for (const row of body.results)
          if (
            Array.isArray(row) &&
            typeof row[0] === "string" &&
            allowed.has(row[0]) &&
            Number.isSafeInteger(row[1]) &&
            row[1] >= 0
          )
            counts.set(row[0], row[1]);
        return { available: true, counts };
      } catch (error) {
        if (!(
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "SyntaxError")
        ))
          logError("studio.media.analytics", error);

        return unavailable;
      }
    },
  };
}
