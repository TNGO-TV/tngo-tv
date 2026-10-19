'use client';
import { useEffect,useState } from 'react';
import { displayDate,eventState,type HomeSection } from '../lib/domain/homepage';
import { HomePhotoCredit } from './homepage-photo';
export function HomeLiveEvents({section:s}:{section:HomeSection}) {
 const [now,setNow]=useState(()=>Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
 return <section className="homeLiveEvents" id="events"><header><div><p className="eyebrow">{s.label}</p><h2>{s.title}</h2></div>{s.text&&<p>{s.text}</p>}</header><div className="homeEventGrid">{s.items.map((event,index)=>{const state=eventState(event,now);return <article key={event.id} className={`homeEventCard ${index===0?'homeEventFeature':''} ${state==='Live now'?'isLive':''}`}>
 {event.image.src&&<><img className="homeEventImage" src={event.image.src} alt={event.image.alt} loading="lazy"/><HomePhotoCredit image={event.image}/></>}
 <div className="homeEventBody"><div className="homeEventTop"><span className="homeEventState">{state==='Live now'&&<i aria-hidden="true"/>}{state}</span><span>{event.label}</span></div><div className="homeEventDate"><time dateTime={event.date}>{displayDate(event.date)}</time>{event.endDate&&event.endDate!==event.date&&<> — <time dateTime={event.endDate}>{displayDate(event.endDate)}</time></>}</div><h3>{event.title}</h3><p className="homeEventLocation">{event.location}</p>{event.text&&<p>{event.text}</p>}<div className="homeEventBottom"><span>{event.coverage==='tngo'?'TNGO broadcast':`Organiser: ${event.source||'See event details'}`}</span>{event.status!=='cancelled'&&event.href&&<a href={event.href}>{state==='Live now'?'Watch live':state==='Watch replay'?'Watch replay':'Event details'} <b aria-hidden="true">↗</b></a>}</div></div></article>;})}</div>{s.detail&&<p className="homeEventsNote">{s.detail}</p>}</section>;
}
