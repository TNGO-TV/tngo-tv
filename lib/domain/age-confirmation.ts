/** Session cookie set when a viewer confirms they are 18 or older. The server reads it so a
 * confirmed viewer never receives the age gate in the first HTML of a page. */
export const AGE_COOKIE = "tngo_age";

export function ageConfirmedFromCookie(cookieHeader: string | null | undefined) {
  return /(?:^|;\s*)tngo_age=1(?:;|$)/.test(cookieHeader ?? "");
}
