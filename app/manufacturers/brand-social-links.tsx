"use client";

import { useEffect, useState } from "react";
import styles from "./brand-social-links.module.css";

type SocialLink = {
  provider: string;
  label: string;
  handle: string;
  profileUrl: string;
};

export function BrandSocialLinks({ slug, brandName }: { slug: string; brandName: string }) {
  const [result, setResult] = useState<{ slug: string; links: SocialLink[] }>({ slug: "", links: [] });

  useEffect(() => {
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
  }, [slug]);

  const links = result.slug === slug ? result.links : [];
  if (links.length === 0) return null;
  return (
    <section className={styles.socials} aria-labelledby={`${slug}-social-heading`}>
      <div>
        <p>OFFICIAL LINKS</p>
        <h2 id={`${slug}-social-heading`}>Follow {brandName}</h2>
      </div>
      <nav aria-label={`${brandName} official social profiles`}>
        {links.map((link) => (
          <a href={link.profileUrl} target="_blank" rel="noopener noreferrer" key={`${link.provider}-${link.profileUrl}`}>
            <span>{link.label}</span>
            {link.handle && <small>{link.handle}</small>}
            <b aria-hidden="true">↗</b>
          </a>
        ))}
      </nav>
    </section>
  );
}
