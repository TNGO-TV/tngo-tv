import type { HomeNewsSponsor } from '../../lib/domain/home-news';

/** "Sponsored by" + sponsor logo lockup, shared by the TNGO Sport News row and the Featured Events strip. */
export function SponsorLockup({ sponsor, layout = 'inline' }: { sponsor?: HomeNewsSponsor; layout?: 'inline' | 'stacked' }) {
  if (!sponsor) return null;
  return <div className={`homeNewsSponsor${layout === 'stacked' ? ' isStacked' : ''}`}>
    <span className="homeNewsSponsorRule" aria-hidden="true" />
    <span className="homeNewsSponsorLabel">Sponsored by</span>
    <a href={sponsor.href} rel="sponsored noopener" target="_blank">
      <img src={sponsor.logo.src} alt={sponsor.name} width={sponsor.logo.width} height={sponsor.logo.height} decoding="async" />
    </a>
  </div>;
}
