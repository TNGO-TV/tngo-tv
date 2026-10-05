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
    <main className="networkBroadcast">
      <nav className="networkMove" aria-label="TNGO">{links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      <section className="networkFrame" aria-label={title}>
        <p className="networkIdent">TNGO</p>
        <h1>{title}</h1>
        <p className="networkLine">{line}</p>
        <div className="networkLower">
          <span className="networkLogo" data-slot="logo_on_light" data-size="1800x600" aria-label="Logo slot. The badge is not part of the logo." />
          {verified ? <span className="networkBadge" data-mark="tngo-badge">TNGO verified</span> : null}
          <a href="/">Home</a>
          <a href="/academy">Academy</a>
          <a href="/creators/example">Creator</a>
        </div>
      </section>
    </main>
  );
}
