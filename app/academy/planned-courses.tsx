import Link from "next/link";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import { DiscoveryFilter } from "../discovery-filter";

export function PlannedCourses({ firearmsOnly = false }: { firearmsOnly?: boolean }) {
  const courses = firearmsOnly ? plannedAcademyCourses.filter(course => course.slug === "firearms-101") : plannedAcademyCourses;
  const items = courses.map(course => ({
    key: course.slug,
    text: `${course.title} ${course.topics.join(" ")}`,
    content: <article className="academyCourseCard"><div className="academyCourseBody"><p>COURSE IN PREPARATION</p><h3>{course.title}</h3>{course.topics.length > 0 && <ul>{course.topics.map(topic => <li key={topic}>{topic}</li>)}</ul>}<Link className="academyTextLink" href={`/academy/upcoming/${course.slug}`}>Explore course plan <b>→</b></Link></div></article>,
  }));
  const topicItems = firearmsOnly ? courses.flatMap(course => course.topics.map((topic, index) => ({
    key: `${course.slug}-topic-${index + 1}`,
    text: `${course.title} ${topic}`,
    content: <article className="academyCourseCard"><div className="academyCourseBody"><p>FIREARMS 101 · TOPIC {index + 1}</p><h3>{topic}</h3><p>Lesson video in preparation.</p><Link className="academyTextLink" href={`/academy/upcoming/${course.slug}#topic-${index + 1}`}>View topic <b>→</b></Link></div></article>,
  }))) : [];
  return <section className="academySection" aria-labelledby="planned-courses-heading">
    <div className="academySectionHead"><div><p className="eyebrow red">IN PREPARATION</p><h2 id="planned-courses-heading">{firearmsOnly ? "Your Firearms 101 foundation." : "Coming to the Academy."}</h2></div><p>Explore the course plans. Videos and enrolment will open after review.</p></div>
    <DiscoveryFilter label={firearmsOnly ? "Search Firearms 101 courses and topics" : "Search upcoming courses"} className="academyCourseGrid" items={[...items, ...topicItems]} />
  </section>;
}
