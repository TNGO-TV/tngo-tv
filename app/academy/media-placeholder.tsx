export function MediaPlaceholder({label}:{label:string}) {
  return <div className="academyMediaPlaceholder" role="img" aria-label={`${label} placeholder. Video not yet available.`}><span aria-hidden="true">▷</span><strong>{label}</strong><small>Video placeholder · 16:9</small><p>Video coming soon</p></div>;
}
