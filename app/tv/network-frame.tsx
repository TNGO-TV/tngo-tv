import "./network-frame.css";

const links = [
  ["/", "Home"],
  ["/brands/pof-usa", "POF USA"],
  ["/brands/hardy-rifles", "Hardy Rifles"],
  ["/brands/archon-firearms", "Archon Firearms"],
  ["/brands/grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
  ["/academy", "Academy"],
  ["/creators/example", "Creator"],
] as const;

export function NetworkFrame({ title, line, verified = false }: { title: string; line: string; verified?: boolean }) {
  return (
    <main className="networkFrame">
      <nav aria-label="TNGO">{links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      <section>
        <div className="networkHero" data-slot="channel_hero" />
        <header>
          <span className="networkLogo" data-slot="logo_on_light">Logo</span>
          {verified ? <span className="networkBadge" data-mark="tngo-badge">TNGO Verified</span> : null}
          <h1>{title}</h1>
          <p>{line}</p>
        </header>
      </section>
    </main>
  );
}
