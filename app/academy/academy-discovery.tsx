"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import { academySubjects } from "../../lib/domain/academy-layout";
import { AcademyBanner } from "./academy-banner";
import { MediaPlaceholder } from "./media-placeholder";
import { CourseCard } from "./academy-components";


const subjectForPlan = ["Reloading", "Precision Rifle", "Tactical Training", "Firearms 101"];
const planCopy = ["Build your understanding from the beginning.", "Prepare for your next precision rifle challenge.", "Knowledge for a more prepared household.", "Safe Storage · Responsible Ownership · Critical Gun Care"];
function matchesSubject(title:string, channel:string, subject:string) {
  if(subject === "All subjects")return true;
  const text=`${title} ${channel}`.toLowerCase();
  return subject === "Precision Rifle" ? /prs|precision/.test(text) : subject === "Tactical Training" ? /prepared|castle|tactical/.test(text) : text.includes(subject.toLowerCase());
}
export function AcademyDiscovery({courses,unavailable,initialSubject=""}:{courses:PublishedAcademyCourse[];unavailable:boolean;initialSubject?:string}) {
  const [query,setQuery]=useState("");
  const [subject,setSubject]=useState<string>(academySubjects.find(s=>s.slug===initialSubject)?.name??"All subjects");
  const search=query.trim().toLowerCase();
  const published=useMemo(()=>courses.filter(c=>matchesSubject(c.title,c.academyChannelName,subject)&&`${c.title} ${c.shortDescription} ${c.instructorName??""} ${c.academyChannelName}`.toLowerCase().includes(search)),[courses,search,subject]);
  const planned=plannedAcademyCourses.map((course,index)=>({...course,index,subject:subjectForPlan[index]})).filter(c=>!courses.some(p=>p.slug===c.slug)).filter(c=>(subject==="All subjects"||c.subject===subject)&&`${c.title} ${c.topics.join(" ")} ${c.subject}`.toLowerCase().includes(search));
  const reset=()=>{setQuery("");setSubject("All subjects");};
  return <div className="academyMarket">
    <div className="amSearchBar">
      <Link href="/academy" className="amWordmark">TNGO <b>ACADEMY</b></Link>
      <label className="amSearch"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search Academy courses and topics" placeholder="What do you want to learn?" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <Link href="/academy/library">My learning</Link><Link className="amTeach" href="/course-studio">Teach on TNGO ↗</Link>
    </div>
    <section className="amHero" aria-labelledby="academy-market-title">
      <div className="amHeroCard"><p className="amEyebrow">KNOWLEDGE. CONFIDENCE. RESPONSIBILITY.</p><h1 id="academy-market-title">Your next chapter<br/>starts here.</h1><p>Build practical knowledge for the range, your home and the responsibilities of ownership.</p><a className="amButton" href="#academy-course-selection">Explore the courses <span>→</span></a></div>
      <AcademyBanner slot={initialSubject && academySubjects.some(s=>s.slug===initialSubject)?`${initialSubject}_feature`:"academy_feature"} feature />
    </section>
    <section className="amCatalogue" id="academy-course-selection" aria-labelledby="am-catalogue-title">
      <header><h2 id="am-catalogue-title">A place to build your knowledge.</h2><p>Explore responsible ownership, precision shooting and preparedness. Find your starting point.</p></header>
      <div className="amBrowseRow"><h3>{subject === "All subjects" ? "Explore our courses" : subject}</h3>{(search||subject!=="All subjects")&&<button onClick={reset}>Clear filters</button>}</div>
      <p className="amResults" aria-live="polite">{search ? `Results for “${query.trim()}” · ` : ""}{published.length+planned.length} {published.length+planned.length===1?"course":"courses"}{subject!=="All subjects"?` in ${subject}`:""}</p>
      {unavailable&&<p className="amAvailability" role="status">Available courses could not be loaded. You can still explore the upcoming course plans below.</p>}
      {published.length>0&&<section aria-labelledby="am-available-title"><h3 id="am-available-title">Available to learn</h3><div className="amCourseGrid">{published.map(c=><CourseCard key={c.id} course={c}/>)}</div></section>}
      {planned.length>0&&<section aria-labelledby="am-upcoming-title"><div className="amRowHeading"><h3 id="am-upcoming-title">Coming to TNGO Academy</h3><span>Explore the plans. Enrolment opens after review.</span></div><div className="amCourseGrid">{planned.map(c=><article className="amPlan" key={c.slug}>
        <Link href={`/academy/upcoming/${c.slug}`} className={`amPlanCover amCover${c.index}`} aria-label={`Explore ${c.title}`}><span>TNGO ACADEMY</span><strong>{c.subject}</strong><i aria-hidden="true">0{c.index+1}</i><small className="amCoverHint">Course cover placeholder · 16:9</small></Link>
        <div className="amPlanBody"><p>{c.subject}</p><h4><Link href={`/academy/upcoming/${c.slug}`}>{c.title}</Link></h4><div>{planCopy[c.index]}</div><span className="amUpcomingBadge">Upcoming course</span><Link className="amPlanLink" href={`/academy/upcoming/${c.slug}`}>View course plan <span>→</span></Link></div>
      </article>)}</div></section>}
      {!published.length&&!planned.length&&!search&&<MediaPlaceholder label={`${subject === "All subjects" ? "Course" : subject} video`} />}
      {!published.length&&!planned.length&&<div className="amNoResults"><h3>No courses match these filters.</h3><p>Try a course name or a topic such as Safe Storage.</p><button className="amButton" onClick={reset}>Show all courses</button></div>}
    </section>
    <AcademyBanner slot="academy_sponsor" />
    <section className="amFoundation"><div><span className="amEyebrow">START WITH THE ESSENTIALS</span><h2>Responsible ownership starts with knowledge.</h2><p>Explore Firearms 101: Safe Storage, Responsible Ownership and Critical Gun Care.</p><Link href="/academy?subject=firearms-101" className="amButton">Explore Firearms 101 →</Link></div><div className="amTopicList">{plannedAcademyCourses[3].topics.map((topic,i)=><Link key={topic} href={`/academy/upcoming/firearms-101#topic-${i+1}`}><span>0{i+1}</span><b>{topic}</b><span>↗</span></Link>)}</div></section>
  </div>;
}
