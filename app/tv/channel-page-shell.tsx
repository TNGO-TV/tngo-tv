import { pageShellControls, type PageShellAsset, type PageShellKind } from "../../lib/domain/page-shell";
import { channelArtworkSpec } from "../../lib/domain/channel-studio";
import "./channel-screen.css";

type ChannelPageShellProps = {
  kind: PageShellKind;
  name: string;
  description: string;
  assets: readonly PageShellAsset[];
};

export default function ChannelPageShell({ kind, name, description }: ChannelPageShellProps) {
  const controls = pageShellControls(kind);
  const logo = channelArtworkSpec("logo_on_light");
  const hero = channelArtworkSpec("channel_hero");
  const mobile = channelArtworkSpec("channel_hero_mobile");
  return (
    <article className="tngoNetwork" data-kind={kind}>
      <nav className="tngoNetworkBar" aria-label="TNGO">
        <a href="/">TNGO</a>
        <a href="/brands/pof-usa">POF USA</a>
        <a href="/brands/hardy-rifles">Hardy Rifles</a>
        <a href="/brands/archon-firearms">Archon Firearms</a>
        <a href="/brands/grayboe-rifle-stocks">Grayboe Rifle Stocks</a>
        <a href="/academy">Academy</a>
        <a href="/creators/example">Creator</a>
      </nav>
      <section className="tngoNetworkFrame" aria-label={name}>
        <div className="tngoNetworkHero" data-slot="channel_hero">{hero ? `${hero.width} × ${hero.height}` : ""}</div>
        <header className="tngoNetworkId">
          <span className="tngoNetworkLogo" data-slot="logo_on_light">{logo ? `${logo.width} × ${logo.height}` : "Logo"}</span>
          {controls.canShowVerified ? <span className="tngoVerified" data-mark="tngo-badge">{controls.verifiedLabel}</span> : null}
          <h1>{name}</h1>
          {description ? <p>{description}</p> : null}
        </header>
      </section>
      <section className="tngoNetworkRail" aria-label="Artwork">
        <p>Light logo {logo ? `${logo.width} × ${logo.height}` : ""}. Channel hero {hero ? `${hero.width} × ${hero.height}` : ""}. Mobile hero {mobile ? `${mobile.width} × ${mobile.height}` : ""}. The verified mark is not part of the logo.</p>
      </section>
    </article>
  );
}
