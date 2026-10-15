/**
 * Abort any browser request whose host is the production site.
 * @param {{ route: (pattern: string, handler: (route: { request: () => { url: () => string }, abort: () => Promise<void>, continue: () => Promise<void> }) => Promise<void>) => Promise<void> }} page
 */
export async function blockProduction(page) {
  /** @type {string[]} */
  const hits = [];
  await page.route("**/*", async (route) => {
    let host = "";
    try {
      host = new URL(route.request().url()).hostname.toLowerCase();
    } catch {
      host = "";
    }
    if (host === "tngo.tv" || host === "www.tngo.tv" || host.endsWith(".tngo.tv")) {
      hits.push(host);
      await route.abort();
      return;
    }
    await route.continue();
  });
  return hits;
}
