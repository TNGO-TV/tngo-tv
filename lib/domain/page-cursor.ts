/** Cursor contents are public continuation keys, never authority; callers reapply their scope. */
export type PageCursor = [string, string];
export function readPageCursor(
  value: string | null | undefined,
  scope: string,
  invalid: () => never,
  legacyScope?: string,
): PageCursor | null {
  if (!value) return null;
  try {
    if (value.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(value)) return invalid();
    const body = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
          c.charCodeAt(0),
        ),
      ),
    );
    if (
      !Array.isArray(body) ||
      body.length !== 4 ||
      body[0] !== 1 ||
      (body[1] !== scope && (legacyScope === undefined || body[1] !== legacyScope)) ||
      !Array.isArray(body[2]) ||
      body[2].length !== 2 ||
      body[3] !== "keyset" ||
      body[2].some(
        (part: unknown) => typeof part !== "string" || part.length > 512 || part.includes("\0"),
      )
    )
      return invalid();
    return body[2] as PageCursor;
  } catch {
    return invalid();
  }
}
export function writePageCursor(scope: string, keys: PageCursor): string {
  const bytes = new TextEncoder().encode(JSON.stringify([1, scope, keys, "keyset"]));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
export function cursorPage<T>(
  rows: T[],
  size: number,
  scope: string,
  keys: (row: T) => PageCursor,
): T[] & { nextCursor: string | null } {
  const page = rows.slice(0, size) as T[] & { nextCursor: string | null };
  Object.defineProperty(page, "nextCursor", {
    value: rows.length > size ? writePageCursor(scope, keys(page[page.length - 1])) : null,
  });
  return page;
}
