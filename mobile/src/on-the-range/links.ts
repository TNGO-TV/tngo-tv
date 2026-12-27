export function rangeLinkId(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== "https://tngo.tv" || url.username || url.password || url.search || url.hash)
      return null;
    return (
      /^\/r\/((?:DF-)?(?:PST|CRB|PRC|SHT)-\d{2,3}|LOOP-PST|DRYFIRE)$/.exec(url.pathname)?.[1] ??
      null
    );
  } catch {
    return null;
  }
}
