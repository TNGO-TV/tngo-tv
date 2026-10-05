import { channelArtworkSpec } from "../../lib/domain/channel-studio";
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
  const logo = channelArtworkSpec("logo_on_light");
  const hero = channelArtworkSpec("channel_hero");
  const mobile = channelArtworkSpec("channel_hero_mobile");
  return (
    <main className="networkBroadcast">
      <nav className="networkMove" aria-label="TNGO">{links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</nav>
      <section className="networkFrame" aria-label={title}>
        <p className="networkIdent">TNGO</p>
        <h1>{title}</h1>
        <p className="networkLine">{line}</p>
        <div className="networkLower">
          <span className="networkLogo" data-slot="logo_on_light">{logo ? `${logo.width} × ${logo.height}` : ""}</span>
          {verified ? <span className="networkBadge" data-mark="tngo-badge">TNGO verified</span> : null}
          <a href="/academy">Academy</a>
        </div>
        <p className="networkLine">{hero ? `Hero ${hero.width} × ${hero.height}` : ""}. {mobile ? `Mobile ${mobile.width} × ${mobile.height}` : ""}. Badge is not part of the logo.</p>
      </section>
    </main>
  );
}
