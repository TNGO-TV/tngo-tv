import { BrandFrame as FigmaLayoutView } from "../brands/brand-frame";
import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import { BrandContactAction } from "../brands/brand-contact-action";
import Link from "next/link";
import { listNewsArticles } from "../../lib/server/news";
import { homeNewsStory } from "../../lib/server/home-news";
import layouts from "../figma-layouts/data/brands--_slug.json";
import { channelFrameBindings } from "../channels/channel-frame-bindings";
import { BrandFlareDialog } from "./brand-flare-dialog";
import { ChannelPlay } from "../channels/channel-media";
import { BrandFollow } from "../brands/visitor-brand-follow";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";

const frames = layouts as unknown as RouteLayouts;
const SQUARE_MARKS: Record<string, string> = {
  "pof-usa": "/brands/pof/pof-mark.webp",
  "archon-firearms": "/brands/logos/archon-mark-480.webp",
};

export async function BrandPage({ channel }: { channel: VerifiedFoundingBrandChannel }) {
  const name = channel.slug === "grayboe-rifle-stocks" ? "Grayboe" : channel.name;
  const data = await getBrandPresentation(channel);
  const reviewedMark = channel.logo.compact.startsWith(
    `/api/v1/brand-artwork/${channel.slug}/compact_mark?`,
  )
    ? channel.logo.compact
    : undefined;
  const mark = reviewedMark ?? SQUARE_MARKS[channel.slug];
  const logo = mark ?? (channel.logo.hero ? optimizedBrandLogo(channel.logo.hero).src : undefined);
  const links = [
    ...(channel.websiteUrl ? [{ label: "Website", href: channel.websiteUrl }] : []),
    ...(channel.contact.officialUrl
      ? [{ label: "Contact", href: channel.contact.officialUrl }]
      : []),
    ...(channel.socialLinks ?? []).map((link) => ({ label: link.label, href: link.profileUrl })),
  ];
  const first = data.banner ?? data.films[0] ?? data.stories[0];
  const firstFlare = data.flares[0];
  const play = first ? (
    <ChannelPlay item={first} stories={data.stories} />
  ) : firstFlare ? (
    <a className="channelButton channelButtonSecondary" href={`#flare-${firstFlare.id}`}>
      Play
    </a>
  ) : undefined;
  const hero = channel.hero.image
    ? {
        id: "channel-banner",
        title: name,
        image: channel.hero.image,
        href: channel.channelPath,
        width: 1920,
        height: 1080,
      }
    : undefined;
  const label = (tile: (typeof data.films)[number]) => ({ ...tile, label: tile.label ?? name });
  const hasNewsRow = [frames.phone, frames.desktop, frames.tv].some((frame) =>
    frame?.nodes?.some(
      (node) => node.visible && node.text === null && /^(News|News row)( ·|$)/.test(node.name),
    ),
  );
  const articles = hasNewsRow ? await listNewsArticles({ brandSlug: channel.slug, limit: 4 }) : [];
  const news = articles.map((article) => {
    const story = homeNewsStory(article);
    return {
      href: story.href,
      title: story.headline,
      image: story.image ?? "",
      srcSet: story.srcSet,
      label: story.date,
    };
  });
  const bindings = channelFrameBindings(frames, {
    name,
    logo,
    news,
    logoPadding: !mark && channel.slug === "grayboe-rifle-stocks" ? 2 : undefined,
    banner: hero ?? data.banner,
    phoneBanner:
      hero && channel.hero.mobileImage
        ? { ...hero, image: channel.hero.mobileImage, width: 780, height: 1387 }
        : (data.phoneBanner ?? hero),
    films: data.films.map(label),
    stories: data.stories.map(label),
    flares: data.flares.map((flare) => ({ ...flare, href: `#flare-${flare.id}` })),
    about: data.about,
    links,
    follow: <BrandFollow slug={channel.slug} name={name} />,
    play,
  });
  // Brand-only parts of the frame: the About heading names the brand, and the Contact actions
  // are the frame's Website and Contact buttons rather than the channel pages' icon row.
  const channelRow = new Set<string>();
  const nameWidth = new Map<string, number>();
  const brandBindings = bindDevices(frames, (tree, set) => {
    // The name starts beside the mark (the frame's side) even when shorter than the frame copy.
    const info = tree.section("Channel info");
    const title = info ? tree.textNamed(info, "Name") : undefined;
    if (title?.box) nameWidth.set(title.id, title.box[2]);
    const about = tree.section("About");
    if (about) {
      const heading = tree.textNamed(about, "About");
      set(heading, { text: `About ${name}` });
      const body = tree
        .descendants(about)
        .find((node) => node.text !== null && node.id !== heading?.id);
      if (body && data.about) set(body, { text: data.about });
    }
    const actions = tree.section("Contact actions");
    for (const button of actions ? tree.find(actions, "Button") : []) {
      const action = tree.textIn(button)?.text;
      if (action !== "Website" && action !== "Contact") continue;
      set(button, {
        element: (
          <BrandContactAction
            action={action}
            links={links}
            owner={name}
            panelId={`brand-contact-${button.id.replace(/[^a-z0-9]/gi, "-")}`}
          />
        ),
      });
    }
    if (actions) channelRow.add(actions.id);
  });
  for (const [device, extra] of Object.entries(brandBindings)) {
    const base = { ...bindings[device as keyof typeof bindings] };
    for (const id of channelRow) delete base[id];
    for (const [id, width] of nameWidth)
      if (base[id]) base[id] = { ...base[id], widen: base[id].widen ?? width };
    for (const [id, binding] of Object.entries(extra ?? {})) base[id] = { ...base[id], ...binding };
    // The footer's link line keeps the channel binding's links, drawn on the frame baseline.
    for (const [id, binding] of Object.entries(base))
      if (binding.links)
        base[id] = {
          element: (
            <span className="brandFooterLine">
              {binding.links.map((part, index) =>
                part.href ? (
                  <Link key={index} prefetch={false} href={part.href}>
                    {part.text}
                  </Link>
                ) : (
                  part.text
                ),
              )}
            </span>
          ),
        };
    bindings[device as keyof typeof bindings] = base;
  }
  const page = <FigmaLayoutView layouts={frames} bindings={bindings} />;
  if (!data.flares.length) return page;
  return (
    <>
      {page}
      <BrandFlareDialog
        slug={channel.slug}
        name={name}
        ids={data.flares.map((flare) => flare.id)}
      />
    </>
  );
}
