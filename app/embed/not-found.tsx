import { EMBED_REFUSAL_MESSAGE } from "../../lib/server/embed-client";

export default function FilmUnavailable() {
  return <p role="status">{EMBED_REFUSAL_MESSAGE}</p>;
}
