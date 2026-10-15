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
  return label.split(/\s+/).filter(Boolean).map(word => word === 'TNGO' ? word : `${word.charAt(0)}${word.slice(1).toLowerCase()}`).join(' ');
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
  if (item.source && item.title && /origin/i.test(item.label)) return `${name} · ${item.title} ${item.source}`.replace(/\s+/g, ' ').trim();
  if (item.source) return `${name} · ${item.source}`;
  return [name, item.title].filter(Boolean).join(' · ');
}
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

  return <main className="homeFrame" id="top">{!preview && <TngoAgeGate accepted={accepted} onAccept={accept} />}<SiteHeader home eventsAvailable={enabledSectionIds.has("events")}/>{content.sections.filter(section => section.enabled).map(section => {
    switch (section.id) {
      case 'hero': return <section key={section.id} className="homeFrameHero"><p className="eyebrow">{section.label}</p><h1>{section.title.split('\n').map((line, index, lines) => <span key={index}>{line}{index < lines.length - 1 && <br />}</span>)}</h1><p>{section.text}</p>{actions(section.actions)}{section.detail && <div className="homeFrameNote"><i aria-hidden="true" /><span>{section.detail}</span></div>}</section>;
      case 'explore': return <section key={section.id} className="homeFrameBlock" id="explore" aria-label="Explore TNGO"><h2>{section.title || 'Explore'}</h2><div className="homeFrameCards">{section.items.map(item => <a className="homeFrameCard" key={item.id} href={item.href}><span>{item.label}</span><strong>{item.title}</strong><small>{cardText(item.text)}</small></a>)}</div></section>;
      case 'news': return <section key={section.id} className="homeFrameBlock" id="news"><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p>{section.items.length ? <div className="homeFrameRows">{section.items.map(item => <Row key={item.id} href={item.href}>{[item.title, item.source].filter(Boolean).join(' · ')}</Row>)}</div> : <p>Stories will appear here when selected for publication.</p>}</section>;
      case 'watch': return <section key={section.id} className="homeFrameBlock playerSection" id="watch"><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p><HomeMediaPlayer eyebrow={section.label} title={section.detail || section.title} source={section.video || undefined} captions={section.captions||undefined} poster={section.image.src} artwork={section.image.src} sourceDisclosure={section.image.credit} /></section>;
      case 'events': return <section key={section.id} className="homeFrameBlock" id="events"><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.detail || section.text}</p>{section.items.length ? <div className="homeFrameRows">{section.items.map(item => <Row key={item.id} href={item.href}>{eventLine(item)}</Row>)}</div> : <div className="homeFrameEmpty"><h3>The next event starts here.</h3><p>Confirmed dates and viewing details will appear here when announced.</p></div>}</section>;
      case 'shooting-sports':
      case 'creators': return <section key={section.id} className="homeFrameBlock" id={section.id}><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p></section>;
      case 'academy': return <section key={section.id} className="homeFrameBlock" id={section.id}><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p><div className="homeFrameRows">{section.items.map(item => <Row key={item.id} href={item.href}>{academyLine(item)}</Row>)}</div></section>;
      case 'coming-up': return <div key={section.id}><section className="homeFrameBlock" id={section.id}><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><div className="homeFrameRows">{section.items.map(item => <Row key={item.id} href={item.href}>{chapterLine(item)}</Row>)}</div></section><HomepagePartnerSlot slot="home_after_origin" enabled={accepted&&!preview}/><div className="partnerPlacementPair"><HomepagePartnerSlot slot="home_after_hunting" enabled={accepted&&!preview}/><HomepagePartnerSlot slot="home_before_events" enabled={accepted&&!preview}/></div></div>;
      case 'brands': return <section key={section.id} className="homeFrameBlock" id={section.id}><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p><div className="homeFrameRows" aria-label="Featured in the Brands channel">{section.items.map(item => <Row key={item.id} href={item.href}>{item.title}</Row>)}</div></section>;
      case 'charter': return <section key={section.id} className="homeFrameBlock" id={section.id}><p className="eyebrow">{section.label}</p><h2>{oneLine(section.title)}</h2><p>{section.text}</p>{section.detail && <p className="homeFrameCommitment">{section.detail}</p>}</section>;
      case 'footer': return <footer key={section.id} className="homeFrameFooter"><p>{section.title}</p>{socialProfiles.length > 0 && <nav className="officialSocials" aria-label="Official TNGO social profiles">{socialProfiles.map(profile => <a key={profile.provider} href={profile.profileUrl}>{profile.label}</a>)}</nav>}<p className="homeFrameLegal">{section.detail}</p></footer>;
      default: return null;
    }
  })}</main>;
}
