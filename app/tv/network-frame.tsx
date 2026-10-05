import { channelArtworkSpec } from "../../lib/domain/channel-studio";
import "../academy/academy-broadcast.css";
import "./frame-slots.css";

const bar = [
  ["/", "Home"],
  ["/brands/pof-usa", "POF USA"],
  ["/brands/hardy-rifles", "Hardy Rifles"],
  ["/brands/archon-firearms", "Archon Firearms"],
  ["/brands/grayboe-rifle-stocks", "Grayboe Rifle Stocks"],
  ["/academy", "Academy"],
  ["/creators/example", "Creator"],
] as const;

export function NetworkFrame({ title, line, verified = false, current, lower = [] }: { title: string; line: string; verified?: boolean; current?: string; lower?: readonly (readonly [string, string])[] }) {
  const logo = channelArtworkSpec("logo_on_light");
  const hero = channelArtworkSpec("channel_hero");
  const mobile = channelArtworkSpec("channel_hero_mobile");
  return (
    <main className="tngoAcademyBroadcast">
      <nav className="tngoAcademyMove" aria-label="TNGO">{bar.map(([href, label]) => <a key={href} href={href} aria-current={current === href ? "page" : undefined}>{label}</a>)}</nav>
      <section className="tngoAcademyFrame" aria-label={title}>
        <div data-slot="channel_hero" data-size={hero ? `${hero.width}x${hero.height}` : undefined} />
        <p className="tngoAcademyIdent">TNGO</p>
        <h1>{title}</h1>
        <p className="tngoAcademyLine">{line}</p>
        <div className="tngoAcademyLower">
          <span data-slot="logo_on_light" data-size={logo ? `${logo.width}x${logo.height}` : undefined} />
          {verified ? <span data-mark="tngo-badge">TNGO verified</span> : null}
          {lower.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
          <a href="/academy">Academy</a>
          <span hidden data-slot="channel_hero_mobile" data-size={mobile ? `${mobile.width}x${mobile.height}` : undefined} />
        </div>
      </section>
    </main>
  );
}
