"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import { academySubjects } from "../../lib/domain/academy-layout";
import { AcademyBanner } from "./academy-banner";
import { CourseCard } from "./academy-components";


const subjectForPlan = ["Reloading", "Precision Rifle", "Tactical Training", "Firearms 101"];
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
      <span className="amWordmark">TNGO ACADEMY</span>
      <label className="amSearch"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search Academy courses and topics" placeholder="What do you want to learn?" value={query} onChange={e=>setQuery(e.target.value)}/></label>

    </div>
    <section className="amHero" aria-labelledby="academy-market-title">
      <div className="amHeroCard"><p className="amEyebrow">LEARN WITH TNGO</p><h1 id="academy-market-title">KNOW MORE.<br/>BE READY.</h1><a className="amButton" href="#academy-course-selection">Explore the courses <span>→</span></a></div>
      <AcademyBanner slot={initialSubject && academySubjects.some(s=>s.slug===initialSubject)?`${initialSubject}_feature`:"academy_feature"} feature />
    </section>
    <section className="amCatalogue" id="academy-course-selection" aria-labelledby="am-catalogue-title">
      <header><h2 id="am-catalogue-title">THE ACADEMY.</h2></header>
      <div className="amBrowseRow"><h3>{subject === "All subjects" ? "Explore our courses" : subject}</h3>{(search||subject!=="All subjects")&&<button onClick={reset}>Clear filters</button>}</div>
      <p className="amResults" aria-live="polite">{search ? `Results for “${query.trim()}” · ` : ""}{published.length+planned.length} {published.length+planned.length===1?"course":"courses"}{subject!=="All subjects"?` in ${subject}`:""}</p>
      {unavailable&&<p className="amAvailability" role="status">Available courses could not be loaded.</p>}
      {published.length>0&&<section aria-labelledby="am-available-title"><h3 id="am-available-title">Available to learn</h3><div className="amCourseGrid">{published.map(c=><CourseCard key={c.id} course={c}/>)}</div></section>}
      {planned.length>0&&<section aria-label="Courses"><div className="amCourseGrid">{planned.map(c=><article className="amPlan" key={c.slug}>
        <Link href={`/academy/upcoming/${c.slug}`} className={`amPlanCover amCover${c.index}`} aria-label={`Explore ${c.title}`}><span>TNGO ACADEMY</span></Link>
        <div className="amPlanBody"><p>{c.subject}</p><h4><Link href={`/academy/upcoming/${c.slug}`}>{c.title}</Link></h4><Link className="amPlanLink" href={`/academy/upcoming/${c.slug}`}>View course <span>→</span></Link></div>
      </article>)}</div></section>}
      {!published.length&&!planned.length&&<div className="amNoResults"><h3>No courses match these filters.</h3><button className="amButton" onClick={reset}>Show all courses</button></div>}
    </section>
    <AcademyBanner slot="academy_sponsor" />
  </div>;
}
