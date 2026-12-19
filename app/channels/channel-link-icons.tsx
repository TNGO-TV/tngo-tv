import { OutboundLink } from "../outbound-link";
import "./channel-link-icons.css";

export type ChannelLink = { label: string; href: string };

type Kind =
  | "website"
  | "contact"
  | "instagram"
  | "youtube"
  | "facebook"
  | "linkedin"
  | "x"
  | "tiktok"
  | "link";

function kindOf(link: ChannelLink): Kind {
  const label = link.label.toLowerCase();
  let host = "";
  try {
    host = new URL(link.href).hostname.replace(/^www\./, "");
  } catch {
    /* relative or invalid: use the label */
  }
  if (/instagram/.test(label + host)) return "instagram";
  if (/youtube|youtu\.be/.test(label + host)) return "youtube";
  if (/facebook|fb\.com/.test(label + host)) return "facebook";
  if (/linkedin/.test(label + host)) return "linkedin";
  if (/tiktok/.test(label + host)) return "tiktok";
  if (/^x$|twitter|(^|\.)x\.com$/.test(label) || /(^|\.)(x|twitter)\.com$/.test(host)) return "x";
  if (/contact|mailto/.test(label) || link.href.startsWith("mailto:")) return "contact";
  if (/website|site|web/.test(label)) return "website";
  return "link";
}

const ICONS: Record<Kind, React.ReactNode> = {
  website: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
    </>
  ),
  contact: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3.5 6.5 8.5 7 8.5-7" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  youtube: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="m10 9 6 3-6 3Z" fill="currentColor" stroke="none" />
    </>
  ),
  facebook: (
    <path
      d="M14 22v-9h3l.5-4H14V7c0-1 .3-2 2-2h2V1.2h-3c-4 0-5 2-5 5V9H7v4h3v9"
      fill="currentColor"
      stroke="none"
    />
  ),
  linkedin: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M7 10v7M11 17v-7M11 13c0-4 6-4 6 0v4" />
      <circle cx="7" cy="7" r="1" fill="currentColor" />
    </>
  ),
  x: <path d="m5 4 14 16M19 4 5 20" />,
  tiktok: <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5M14 3c.4 2.6 2.2 4.4 5 4.6" />,
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
};

/** One link's icon, drawn the same way as the icon row. */
export function ChannelLinkIcon({ link, size = 22 }: { link: ChannelLink; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      preserveAspectRatio="xMidYMid meet"
      style={{ flexShrink: 0 }}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[kindOf(link)]}
    </svg>
  );
}

/**
 * A channel's links as a row of icons, with each address behind its icon. A
 * long company name or URL never shows as text, so the page never stops or
 * overflows; the label is the accessible name and the hover title.
 */
export function ChannelLinkIcons({
  links,
  owner,
  slug,
  brand,
}: {
  links: ChannelLink[];
  owner: string;
  slug?: string;
  brand?: boolean;
}) {
  if (!links.length) return null;
  return (
    <nav className="channelLinkIcons" aria-label={`${owner} links`}>
      {links.map((link) => {
        const kind = kindOf(link);
        return (
          <OutboundLink
            key={`${link.label}-${link.href}`}
            href={link.href}
            title={link.label}
            aria-label={`${owner}: ${link.label}`}
            section={brand ? "brand_page" : "partner_directory"}
            linkType={brand ? "brand_website" : "org_website"}
            entityId={slug ? `channel:${slug}` : undefined}
            entityName={owner}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              preserveAspectRatio="xMidYMid meet"
              style={{ flexShrink: 0 }}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {ICONS[kind]}
            </svg>
          </OutboundLink>
        );
      })}
    </nav>
  );
}
