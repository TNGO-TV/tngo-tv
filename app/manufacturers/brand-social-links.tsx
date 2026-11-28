"use client";

import { useEffect, useState } from "react";
import styles from "./brand-social-links.module.css";

type SocialLink = {
  provider: string;
  label: string;
  handle: string;
  profileUrl: string;
};

export function BrandSocialLinks({
  slug,
  brandName,
  initialLinks,
}: {
  slug: string;
  brandName: string;
  initialLinks?: ReadonlyArray<SocialLink>;
}) {
  const [result, setResult] = useState<{ slug: string; links: SocialLink[] }>({
    slug: "",
    links: [],
  });

  useEffect(() => {
    if (initialLinks) return;
    const controller = new AbortController();
    let active = true;
    void fetch(`/api/v1/channels/${encodeURIComponent(slug)}/social-links`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return { links: [] };
        return (await response.json()) as { links?: SocialLink[] };
      })
      .then((payload) => {
        if (active) setResult({ slug, links: payload.links ?? [] });
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setResult({ slug, links: [] });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [slug, initialLinks]);

  const links = initialLinks ?? (result.slug === slug ? result.links : []);
  if (links.length === 0)
    return (
      <nav className={styles.socials} aria-label={`${brandName} social profiles`}>
        <span className="edTextPlaceholder" data-placeholder="text">
          Links
        </span>
      </nav>
    );
  return (
    <nav className={styles.socials} aria-label={`${brandName} social profiles`}>
      {links.map((link) => (
        <a
          href={link.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${brandName} on ${link.label}`}
          title={link.label}
          key={`${link.provider}-${link.profileUrl}`}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            aria-hidden="true"
          >
            {link.provider.toLowerCase().includes("instagram") ? (
              <>
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
              </>
            ) : link.provider.toLowerCase().includes("youtube") ? (
              <>
                <rect x="2" y="5" width="20" height="14" rx="4" />
                <path d="m10 9 6 3-6 3Z" fill="currentColor" stroke="none" />
              </>
            ) : link.provider.toLowerCase().includes("facebook") ? (
              <path
                d="M14 22V13h3l.5-4H14V7c0-1 .3-2 2-2h2V1h-3c-4 0-5 2-5 5v3H7v4h3v9"
                fill="currentColor"
                stroke="none"
              />
            ) : link.provider.toLowerCase().includes("linkedin") ? (
              <>
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <path d="M7 10v7M11 17v-7M11 13c0-4 6-4 6 0v4" />
                <circle cx="7" cy="7" r="1" fill="currentColor" />
              </>
            ) : (
              <path d="m5 4 14 16M19 4 5 20" />
            )}
          </svg>
        </a>
      ))}
    </nav>
  );
}
