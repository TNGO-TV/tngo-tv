import "../editorial/media-frame.css";
import "./placecard.css";
import { mediaPlaceholder, type MediaPlaceholderKind } from "../../lib/domain/media-placeholders";

/** An empty media slot: a neutral box at the slot's shape, with no words in it. */
export function Placecard({
  kind = "image",
  className = "",
}: {
  kind?: MediaPlaceholderKind;
  className?: string;
}) {
  return (
    <div
      className={`edMedia edPlacecard ${className}`.trim()}
      style={{ aspectRatio: mediaPlaceholder(kind).aspect }}
      data-placeholder-kind={kind}
      aria-hidden="true"
    />
  );
}
