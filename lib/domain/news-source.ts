/** Only canonical private Studio source links may survive a newsroom draft edit. */
export function studioSourceHref(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value, "https://tngo.tv");
    if (
      url.origin !== "https://tngo.tv" ||
      url.pathname !== "/studio" ||
      url.hash ||
      url.username ||
      url.password
    )
      return undefined;
    const entries = [...url.searchParams.entries()];
    if (
      entries.length !== 2 ||
      !["director", "source"].every((key) =>
        /^[a-zA-Z0-9_-]{1,160}$/.test(url.searchParams.get(key) ?? ""),
      )
    )
      return undefined;
    return `https://tngo.tv/studio?director=${url.searchParams.get("director")}&source=${url.searchParams.get("source")}`;
  } catch {
    return undefined;
  }
}
