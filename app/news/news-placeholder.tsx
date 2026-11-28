import "./news-placeholder.css";

/** A plain 16:9 tile in the panel colour. Used wherever a News photo is missing. */
export function NewsTile({ className }: { className?: string }) {
  return <span className={className ? `newsTile ${className}` : "newsTile"} aria-hidden="true" />;
}

function Bars({ lines }: { lines: string[] }) {
  return (
    <span className="newsTileBars" aria-hidden="true">
      {lines.map((kind, i) => (
        <span key={i} className={`newsBar ${kind}`.trim()} />
      ))}
    </span>
  );
}

/** News index with no published editions: lead tile, text bars and earlier-edition rows. No copy. */
export function NewsIndexPlaceholder() {
  return (
    <div className="frameArtwork" aria-hidden="true">
      <NewsTile />
      <Bars lines={["isMeta", "isTitle isLong", "isTitle isMid", "", "isLong", "isShort"]} />
      <div className="newsTileRows">
        {[0, 1, 2].map((i) => (
          <div key={i} className="newsTileRow">
            <NewsTile />
            <Bars lines={["isMid", "isMeta"]} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Homepage News row with no stories: one lead tile and two smaller tiles. No copy. */
export function HomeNewsPlaceholder() {
  return (
    <div className="newsTileGrid" aria-hidden="true">
      <div>
        <NewsTile />
        <Bars lines={["isMeta", "isTitle isLong", "isTitle isMid"]} />
      </div>
      <div>
        {[0, 1].map((i) => (
          <div key={i}>
            <NewsTile />
            <Bars lines={["isMeta", "isLong"]} />
          </div>
        ))}
      </div>
    </div>
  );
}
