import { pageShellCanPublish, pageShellControls, type PageShellAsset, type PageShellKind } from "../../lib/domain/page-shell";
import { channelArtworkSpec } from "../../lib/domain/channel-studio";

type ChannelPageShellProps = {
  kind: PageShellKind;
  name: string;
  description: string;
  assets: readonly PageShellAsset[];
};

export default function ChannelPageShell({ kind, name, description, assets }: ChannelPageShellProps) {
  const controls = pageShellControls(kind);
  const publish = pageShellCanPublish({ kind, name, description, assets });
  const logo = channelArtworkSpec("logo_on_light");
  const hero = channelArtworkSpec("channel_hero");
  const mobile = channelArtworkSpec("channel_hero_mobile");
  return (
    <article className="tngoChannelShell" data-kind={kind} data-publishable={publish.ok ? "yes" : "no"}>
      <div className="tngoChannelHero" data-fit="cover" data-slot="channel_hero">{hero ? `${hero.width} × ${hero.height}` : ""}</div>
      <div className="tngoChannelHeroMobile" data-fit="cover" data-slot="channel_hero_mobile">{mobile ? `${mobile.width} × ${mobile.height}` : ""}</div>
      <header>
        <div className="tngoChannelLogo" data-slot="logo_on_light">{logo ? `${logo.width} × ${logo.height}` : ""}</div>
        {controls.canShowVerified ? <span data-mark={controls.verifiedMark}>{controls.verifiedLabel}</span> : null}
        <h1>{name}</h1>
        <p>{description}</p>
      </header>
      <nav aria-label="Channel sections">
        <a href="#videos">Videos</a>
        {controls.canPublishEducation ? <a href="#education">Education</a> : null}
        <a href="#about">About</a>
      </nav>
      {!publish.ok ? <ul>{publish.rejections.map((item) => <li key={item.slot}>{item.reason}</li>)}</ul> : null}
    </article>
  );
}
