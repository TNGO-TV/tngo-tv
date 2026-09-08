type SiteHeaderProps = {
  home?: boolean;
};

export function SiteHeader({ home = false }: SiteHeaderProps) {
  const destination = (hash: string) => `${home ? "" : "/"}#${hash}`;
  const brandsDestination = home ? "#brands" : "/manufacturers";

  return (
      <header className="siteHeader">
        <a className="siteBrand" href={home ? "#top" : "/"} aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>TV</span>
        </a>
        <nav className="sitePrimaryNav" aria-label="Primary navigation">
          <a href={destination("watch")}>Watch</a>
          <details className="academyNav">
            <summary>Academy</summary>
            <div>
              <a href="/academy">Academy home</a>
              <a href="/academy/firearms-101">Firearms 101</a>
              <a href="/academy/library">My library</a>
            </div>
          </details>
          <a href={destination("creators")}>Creators</a>
          <a href={brandsDestination}>Brands</a>
          <a href={destination("shooting-sports")}>Shooting Sports</a>
          <a href={destination("events")}>Events</a>
        </nav>
        <div className="headActions">
          <a href="/account">My account</a>
          <a className="join" href="/sign-up">Join TNGO</a>
        </div>
      </header>
  );
}
