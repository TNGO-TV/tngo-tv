import { PublicImage } from "../editorial/public-image";
import "./short-form.css";

type ShortFormCard = {
  id: string;
  title: string;
  cardArtworkPath: string | null;
  watchPagePath?: string | null;
};

/** Public cards contain no player: only the destination requests playback. */
export function ShortFormRail({
  items,
  brandName,
  title = "Short-form videos",
}: {
  items: ShortFormCard[];
  brandName: string;
  title?: string;
}) {
  const unique = [
    ...new Map(items.filter((item) => item.watchPagePath).map((item) => [item.id, item])).values(),
  ];
  if (!unique.length)
    return (
      <section
        className="shortFormSection"
        aria-label={`${brandName} ${title.toLowerCase()}`}
        data-row-placeholders="true"
      >
        <header>
          <h2>{title}</h2>
        </header>
        <div className="shortFormRail">
          {Array.from({ length: 4 }, (_, index) => (
            <div className="shortFormCard" key={`placeholder-${index}`}>
              <div className="shortFormCardVisual" data-placeholder-kind="story"></div>
            </div>
          ))}
        </div>
      </section>
    );
  return (
    <section className="shortFormSection" aria-label={`${brandName} ${title.toLowerCase()}`}>
      <header>
        <h2>{title}</h2>
        <p>Quick watches from {brandName}.</p>
      </header>
      <div className="shortFormRail">
        {unique.map((item) => (
          <a
            data-member-action="story"
            className="shortFormCard"
            key={item.id}
            href={item.watchPagePath!}
          >
            <div className="shortFormCardVisual">
              {/* Existing approved artwork is contained, never cropped into a fabricated portrait. */}
              {item.cardArtworkPath ? (
                <PublicImage
                  src={item.cardArtworkPath}
                  srcSet={`${item.cardArtworkPath} 1x`}
                  width={1080}
                  height={1920}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <div className="shortFormTitleCanvas" aria-hidden="true">
                  <small>{brandName}</small>
                  <strong>{item.title}</strong>
                  <em>Watch video</em>
                </div>
              )}
              <span className="shortFormPlayCue" aria-hidden="true">
                ▶
              </span>
            </div>
            <h3>{item.title}</h3>
          </a>
        ))}
      </div>
    </section>
  );
}
