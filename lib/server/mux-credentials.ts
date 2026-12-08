/** Secrets pasted from a .env file often keep their quotes or a trailing newline; Mux then answers 401. */
export function cleanMuxCredential(value: string | undefined): string | undefined {
  if (typeof value !== "string") return value;
  let cleaned = value.trim();
  if (/^(["'`])[\s\S]*\1$/.test(cleaned)) cleaned = cleaned.slice(1, -1).trim();
  return cleaned;
}

/** Shape only, never the values: tells an owner which pasted key is off. */
export function muxCredentialShape(tokenId: string | undefined, tokenSecret: string | undefined) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const id = cleanMuxCredential(tokenId) ?? "";
  const secret = cleanMuxCredential(tokenSecret) ?? "";
  return {
    idLooksLikeTokenId: uuid.test(id),
    secretLength: secret.length,
    secretHasOnlyTokenCharacters: /^[A-Za-z0-9+/=]+$/.test(secret),
    looksSwapped: !uuid.test(id) && uuid.test(secret),
    hadSurroundingSpaceOrQuotes:
      (tokenId ?? "") !== id || (tokenSecret ?? "") !== secret,
  };
}
