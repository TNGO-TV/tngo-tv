import Link from "next/link";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import { DiscoveryFilter } from "../discovery-filter";

export function PlannedCourses({ firearmsOnly = false }: { firearmsOnly?: boolean }) {
  const courses = firearmsOnly ? plannedAcademyCourses.filter(course => course.slug === "firearms-101") : plannedAcademyCourses;
  return <section className="academySection" aria-labelledby="planned-courses-heading">
    <div className="academySectionHead"><div><p className="eyebrow red">IN PREPARATION</p><h2 id="planned-courses-heading">{firearmsOnly ? "Your Firearms 101 foundation." : "Coming to the Academy."}</h2></div><p>Explore the course plans. Videos and enrolment will open after review.</p></div>
    <DiscoveryFilter label="Search upcoming courses" className="academyCourseGrid" items={courses.map(course => ({key:course.slug,text:`${course.title} ${course.topics.join(" ")}`,content:<article className="academyCourseCard"><div className="academyCourseBody"><p>COURSE IN PREPARATION</p><h3>{course.title}</h3>{course.topics.length > 0 && <ul>{course.topics.map(topic => <li key={topic}>{topic}</li>)}</ul>}<Link className="academyTextLink" href={`/academy/upcoming/${course.slug}`}>Explore course plan <b>→</b></Link></div></article>}))} />
    {firearmsOnly && <div className="academyCourseGrid">{plannedAcademyCourses[3].topics.map((topic,index) => <article className="academyCourseCard" key={topic}><div className="academyCourseBody"><p>FIREARMS 101 · TOPIC {index+1}</p><h3>{topic}</h3><Link className="academyTextLink" href={`/academy/upcoming/firearms-101#topic-${index+1}`}>View topic <b>→</b></Link></div></article>)}</div>}
  </section>;
}
