'use client';
import { useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { HomepageContent, HomeAction, HomeItem } from '../lib/domain/homepage';
import { HomeMediaPlayer } from './home-media-player';
import { HomepagePartnerSlot } from './homepage-partner-slot';
import { SiteHeader } from './site-header';
import { TngoAgeGate, useTngoAgeGate } from './age-gate';
import './home-frame.css';

function oneLine(value: string) { return value.replace(/\s*\n\s*/g, ' ').trim(); }
function buttonLabel(label: string) { return label.replace(/\s*[↗→]\s*$/, ''); }
function cardText(text: string) {
  const cleaned = text.replace(/\s*[↗→]\s*$/, '').replace(/^Explore the /i, '').replace(/^Explore /i, '');
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : cleaned;
}
function shownDate(date: string) {
  return date ? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
}
function displayName(label: string) {
  const small = new Set(['a', 'and', 'for', 'of', 'the']);
  return label.split(/\s+/).filter(Boolean).map((word, index) => {
    if (word === 'TNGO') return word;
    const lower = word.toLowerCase();
    if (index > 0 && small.has(lower)) return lower;
    return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
  }).join(' ');
}
function sentence(value: string) {
  const trimmed = value.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
function eventLine(item: HomeItem) {
  const dated = item.date ? item.endDate && item.endDate !== item.date ? `${shownDate(item.date)} to ${shownDate(item.endDate)}` : shownDate(item.date) : '';
  const discipline = item.label && !/[·|]/.test(item.label) ? displayName(item.label) : '';
  return [item.title, item.location, discipline || dated].filter(Boolean).join(' · ');
}
function academyLine(item: HomeItem) {
  return item.text.includes('·') ? `${item.title} · ${item.text}` : item.title;
}
function chapterLine(item: HomeItem) {
  const name = displayName(item.label) || item.title;
  if (item.source && item.title && /origin/i.test(item.label)) return `${name} · ${item.title} ${sentence(item.source)}`.replace(/\s+/g, ' ').trim();
  if (item.source) return `${name} · ${sentence(item.source)}`;
  return [name, item.title].filter(Boolean).join(' · ');
}
const signedBrandPaths: Record<string,string> = {hardy:'/brands/hardy-rifles',pof:'/brands/pof-usa',archon:'/brands/archon-firearms',grayboe:'/brands/grayboe-rifle-stocks'};
const signedBrandNames:Record<string,string>={hardyrifles:signedBrandPaths.hardy,pofusa:signedBrandPaths.pof,archonfirearms:signedBrandPaths.archon,grayboe:signedBrandPaths.grayboe,grayboeriflestocks:signedBrandPaths.grayboe};
function Row({ href, children }: { href?: string; children: string }) {
  const body = <><i aria-hidden="true" />{children}</>;
  return href ? <a className="homeFrameRow" href={href}>{body}</a> : <div className="homeFrameRow">{body}</div>;
}

export function HomepageView({ content, preview = false }: { content: HomepageContent; preview?: boolean }) {
  const enabledSectionIds = new Set(content.sections.filter(section => section.enabled).map(section => section.id));
  const { accepted, accept } = useTngoAgeGate();
  const [socialProfiles, setSocialProfiles] = useState<Array<{ provider: string; label: string; profileUrl: string }>>([]);
  useEffect(() => {
    if (preview) return;
    let active = true;
    fetch('/api/v1/tngo-socials', { cache: 'no-store' }).then(r => r.ok ? r.json() as Promise<{ profiles?: Array<{ provider: string; label: string; profileUrl: string }> }> : null).then(r => { if (active) setSocialProfiles(r?.profiles ?? []); }).catch(() => {});
    return () => { active = false; };
  }, [preview]);
  function watchFeaturedFilm(event: ReactMouseEvent<HTMLAnchorElement>) {
    if (event.currentTarget.getAttribute('href') !== '#watch') return;
    const playButton = document.querySelector<HTMLButtonElement>('#watch .homePlayerPlayCue');
    if (!playButton) return;
    event.preventDefault();
    playButton.click();
    document.getElementById('watch')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function actions(items: HomeAction[]) {
    return <div className="heroActions">{items.map((action, index) => {
      const target = action.href.startsWith('#') ? action.href.slice(1) : '';
      if (target && !enabledSectionIds.has(target)) return null;
      return <a key={index} className={index === 0 ? 'primary' : 'ghost'} href={action.href} onClick={watchFeaturedFilm}>{buttonLabel(action.label)}</a>;
    })}</div>;
  }

  return <main className="homeFrame" id="top">{!preview && <TngoAgeGate accepted={accepted} onAccept={accept} />}<SiteHeader home eventsAvailable={enabledSectionIds.has("events")}/><div className="homeFrameBody">{content.sections.filter(section => section.enabled).map(s => {
    switch (s.id) {
      case 'hero': return <section key={s.id} className="homeFrameHero"><p className="eyebrow">{s.label}</p><h1>{s.title.split('\n').map((line, index, lines) => <span key={index}>{line}{index < lines.length - 1 && <br />}</span>)}</h1><p>{s.text}</p>{actions(s.actions)}{s.detail && <div className="homeFrameNote"><i aria-hidden="true" /><span>{s.detail}</span></div>}</section>;
      case 'explore': return <section key={s.id} className="homeFrameBlock" id="explore" aria-label="Explore TNGO"><h2>{s.title || 'Explore'}</h2><div className="homeFrameCards">{s.items.map(i => <a className="homeFrameCard" key={i.id} href={i.href}><span>{i.label}</span><strong>{i.title}</strong><small>{cardText(i.text)}</small></a>)}</div></section>;
      case 'news': return <section key={s.id} className="homeFrameBlock" id="news"><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p>{s.items.length ? <div className="homeFrameRows">{s.items.map(i => <Row key={i.id} href={i.href}>{[i.title, i.source].filter(Boolean).join(' · ')}</Row>)}</div> : <p>Stories will appear here when selected for publication.</p>}</section>;
      case 'watch': return <section key={s.id} className="homeFrameBlock homeFramePlayer" id="watch"><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p><HomeMediaPlayer eyebrow={s.label} title={s.detail || s.title} source={s.video || undefined} captions={s.captions||undefined} poster={s.image.src} artwork={s.image.src} sourceDisclosure={s.image.credit} /></section>;
      case 'events': return <section key={s.id} className="homeFrameBlock" id="events"><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.detail || s.text}</p>{s.items.length ? <div className="homeFrameRows">{s.items.map(i => <Row key={i.id} href={i.href}>{eventLine(i)}</Row>)}</div> : <div className="homeFrameEmpty"><h3>The next event starts here.</h3><p>Confirmed dates and viewing details will appear here when announced.</p></div>}</section>;
      case 'shooting-sports':
      case 'creators': return <section key={s.id} className="homeFrameBlock" id={s.id}><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p></section>;
      case 'academy': return <section key={s.id} className="homeFrameBlock" id={s.id}><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p><div className="homeFrameRows">{s.items.map(i => <Row key={i.id} href={i.href}>{academyLine(i)}</Row>)}</div></section>;
      case 'coming-up': return <div key={s.id}><section className="homeFrameBlock" id={s.id}><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><div className="homeFrameRows">{s.items.map(i => <Row key={i.id} href={i.href}>{chapterLine(i)}</Row>)}</div></section><HomepagePartnerSlot slot="home_after_origin" enabled={accepted&&!preview}/><div className="partnerPlacementPair"><HomepagePartnerSlot slot="home_after_hunting" enabled={accepted&&!preview}/><HomepagePartnerSlot slot="home_before_events" enabled={accepted&&!preview}/></div></div>;
      case 'brands': return <section key={s.id} className="homeFrameBlock" id={s.id}><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p><div className="homeFrameRows" aria-label="Featured in the Brands channel">{s.items.map(i => <Row key={i.id} href={i.href || signedBrandPaths[i.id] || signedBrandNames[i.title.toLowerCase().replace(/[^a-z0-9]/g,'')]}>{i.title}</Row>)}</div>{actions(s.actions)}</section>;
      case 'charter': return <section key={s.id} className="homeFrameBlock" id={s.id}><p className="eyebrow">{s.label}</p><h2>{oneLine(s.title)}</h2><p>{s.text}</p>{s.detail && <p className="homeFrameCommitment">{s.detail}</p>}</section>;
      case 'footer': return <footer key={s.id} className="homeFrameFooter"><p>{s.title}</p>{socialProfiles.length > 0 && <nav className="officialSocials" aria-label="Official TNGO social profiles">{socialProfiles.map(profile => <a key={profile.provider} href={profile.profileUrl}>{profile.label}</a>)}</nav>}<p className="homeFrameLegal">{s.detail}</p></footer>;
      default: return null;
    }
  })}</div></main>;
}
