'use client';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { ringOffset, wheelSlots, type HomeTile } from '../../lib/domain/home-media';

export type WheelTab = { id: string; label: string; tiles: HomeTile[] };

/** Autoplay step, transition and arc geometry (Home v3.1 motion spec). */
export const WHEEL_STEP_MS = 3500;
export const WHEEL_EASE_MS = 600;
export const WHEEL_FADE_MS = 150;
/** Centre card is 1.3x the side cards; side cards are grayscale(1) brightness(.75). */
const SIDE_SCALE = 1 / 1.3;
export const WHEEL_EASING = 'cubic-bezier(.22,1,.36,1)';

/** Arc geometry per breakpoint (Home v3.1 notes): pivot `radius` px below the centre card. */
type WheelGeometry = { radius: number; step: number; side: number };
const PHONE_GEOMETRY: WheelGeometry = { radius: 420, step: 16, side: 3 };
const LAPTOP_GEOMETRY: WheelGeometry = { radius: 980, step: 15, side: 4 };
const TV_GEOMETRY: WheelGeometry = { radius: 1300, step: 15, side: 4 };

export function wheelGeometryFor(width: number): WheelGeometry {
  if (width <= 900) return PHONE_GEOMETRY;
  if (width >= 1600) return TV_GEOMETRY;
  return LAPTOP_GEOMETRY;
}

function useWheelGeometry() {
  const [geometry, setGeometry] = useState(LAPTOP_GEOMETRY);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const update = () => setGeometry(wheelGeometryFor(window.innerWidth));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return geometry;
}

function arcTransform(offset: number, distance: number, { radius, step }: WheelGeometry) {
  const degrees = offset * step;
  const angle = degrees * Math.PI / 180;
  const x = (radius * Math.sin(angle)).toFixed(2), y = (radius * (1 - Math.cos(angle))).toFixed(2);
  return `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${degrees.toFixed(3)}deg) scale(${(1 - (1 - SIDE_SCALE) * distance).toFixed(4)})`;
}

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return reduced;
}

export function PlayIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5-12-7.5z" fill="currentColor" /></svg>;
}

export function CardWheel({ tabs, initialTab, autoplay = true }: { tabs: WheelTab[]; initialTab?: string; autoplay?: boolean }) {
  const [tabId, setTabId] = useState(() => initialTab && tabs.some(tab => tab.id === initialTab) ? initialTab : tabs[0]?.id ?? '');
  const tab = tabs.find(entry => entry.id === tabId) ?? tabs[0];
  const slots = wheelSlots(tab?.tiles ?? []);
  const size = slots.length;
  const [position, setPosition] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null);
  const drag = useRef<{ x: number; id: number; step: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const stage = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const geometry = useWheelGeometry();

  const [dragStep, setDragStep] = useState(240);
  const active = ((Math.round(position) % size) + size) % size;
  const centre = slots[active]?.item ?? null;
  const running = autoplay && !stopped && !hovered && !focused && dragX === null;

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setPosition(value => value + 1);
    }, WHEEL_STEP_MS);
    return () => window.clearTimeout(timer);
  }, [running, position, tabId]);

  const chooseTab = useCallback((id: string) => { setTabId(id); setPosition(0); }, []);
  const stepBy = useCallback((steps: number) => setPosition(value => Math.round(value) + steps), []);

  function cardStep() {
    const card = stage.current?.querySelector<HTMLElement>('.homeWheelCard');
    return Math.max(80, (card?.offsetWidth ?? 300) * 0.75);
  }
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const step = cardStep();
    drag.current = { x: event.clientX, id: event.pointerId, step, moved: false };
    setDragStep(step);
  }
  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    if (!current.moved && Math.abs(dx) > 6) {
      current.moved = true;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    }
    if (current.moved) setDragX(dx);
  }
  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    drag.current = null;
    if (current.moved) {
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      const steps = Math.round((event.clientX - current.x) / current.step);
      setPosition(value => Math.round(value) - steps);
    }
    setDragX(null);
  }
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') { event.preventDefault(); stepBy(1); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); stepBy(-1); }
  }
  function onTabKey(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    chooseTab(next.id);
    document.getElementById(`home-wheel-tab-${next.id}`)?.focus();
  }

  const dragSteps = dragX === null ? 0 : dragX / dragStep;
  const shown = position - dragSteps;
  const transition = dragX !== null ? 'none'
    : reduced ? `opacity ${WHEEL_FADE_MS}ms linear`
    : `transform ${WHEEL_EASE_MS}ms ${WHEEL_EASING}, filter ${WHEEL_EASE_MS}ms ${WHEEL_EASING}, opacity ${WHEEL_EASE_MS}ms ${WHEEL_EASING}`;

  return <section className="homeWheel" aria-roledescription="carousel" aria-label="Featured"
    data-reduced-motion={reduced ? 'true' : 'false'} data-autoplay={running ? 'on' : 'off'}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
    <div className="homeWheelAmbient" aria-hidden="true">
      {centre?.image && <img key={centre.image} src={centre.image} alt="" />}
    </div>
    <div className="homeWheelTabs" role="tablist" aria-label="Featured">
      {tabs.map((entry, index) => <button key={entry.id} id={`home-wheel-tab-${entry.id}`} type="button" role="tab"
        aria-selected={entry.id === tab?.id} aria-controls="home-wheel-panel" tabIndex={entry.id === tab?.id ? 0 : -1}
        onClick={() => chooseTab(entry.id)} onKeyDown={event => onTabKey(event, index)}>{entry.label}</button>)}
    </div>
    <div id="home-wheel-panel" role="tabpanel" aria-labelledby={tab ? `home-wheel-tab-${tab.id}` : undefined} className="homeWheelPanel">
      <div ref={stage} className={`homeWheelStage${dragX !== null ? ' isDragging' : ''}`} tabIndex={0} aria-label={tab?.label}
        onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}
        data-active={active}>
        {slots.map((slot, index) => {
          const offset = ringOffset(index, shown, size);
          const distance = Math.min(Math.abs(offset), 1);
          const isCentre = index === active && dragX === null;
          const hidden = Math.abs(offset) > geometry.side + 0.5;
          const style = {
            transform: arcTransform(offset, distance, geometry),
            filter: `grayscale(${distance}) brightness(${1 - 0.25 * distance})`,
            opacity: hidden ? 0 : 1,
            zIndex: 100 - Math.round(Math.abs(offset) * 10),
            transition,
          };
          const tile = slot.item;
          const body = <>
            <span className="homeWheelArt">{tile?.image && <img src={tile.image} alt="" draggable={false} loading={Math.abs(offset) <= 2 ? 'eager' : 'lazy'} />}</span>
            {isCentre && tile && <span className="homeWheelCaption">{tile.brand && <small>{tile.brand}</small>}<strong>{tile.title}</strong></span>}
          </>;
          const className = `homeWheelCard${isCentre ? ' isCentre' : ''}${tile ? '' : ' isEmpty'}`;
          if (isCentre) return <div key={index} className={className} style={style} data-offset="0" aria-hidden={tile ? undefined : true}>{body}</div>;
          return <button key={index} type="button" className={className} style={style} tabIndex={-1} data-offset={Math.round(offset)}
            aria-hidden={slot.copy || !tile || hidden ? true : undefined} aria-label={tile ? tile.title : undefined}
            onClick={() => { if (!suppressClick.current) stepBy(Math.round(offset)); }}>{body}</button>;
        })}
      </div>
      <p className="homeVisuallyHidden" aria-live={running ? 'off' : 'polite'} aria-atomic="true">{centre ? [centre.title, centre.brand].filter(Boolean).join(', ') : ''}</p>
      <div className="homeWheelActions">
        {centre?.href ? <a className="homeButton" href={centre.href}><PlayIcon />Watch</a> : <span className="homeButton isEmpty" aria-hidden="true" />}
        {autoplay && <button type="button" className="homeWheelPause" aria-pressed={stopped} aria-label={stopped ? 'Play' : 'Pause'} onClick={() => setStopped(value => !value)}>
          {stopped ? <PlayIcon /> : <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" /></svg>}
        </button>}
      </div>
    </div>
  </section>;
}
