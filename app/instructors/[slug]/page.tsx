import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedInstructorProfile } from "../../../lib/server/instructor-public-profiles";
import { CourseGrid, AcademyFooter } from "../../academy/academy-components";
import InstructorAvailabilityPanel from "./availability-panel";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
 const profile = await getPublishedInstructorProfile((await params).slug);
 return profile ? { title: `${profile.displayName} | Instructor | TNGO Academy`, description: profile.headline, alternates: { canonical: profile.profilePath } } : {};
}
export default async function InstructorPage({ params }: Props) {
 const profile = await getPublishedInstructorProfile((await params).slug);
 if (!profile) notFound();
 return <main className="academyPage instructorPage">
   <section className="instructorMasthead" aria-labelledby="instructor-name">
     <p className="eyebrow red">TNGO ACADEMY · INSTRUCTOR</p>
     <h1 id="instructor-name">{profile.displayName}</h1>
     {profile.headline && <p className="instructorHeadline">{profile.headline}</p>}
     <nav aria-label="Instructor profile"><a className="academyJoinButton" href="#instructor-courses">Explore courses</a><a href="#instructor-availability">Available times</a><Link href={"/shop/instructor/" + encodeURIComponent(profile.slug)}>Merchandise</Link><Link href="/academy">Browse Academy</Link></nav>
   </section>
   <section className="instructorCourses" id="instructor-courses" aria-labelledby="instructor-courses-heading">
     <div className="academySectionHead"><div><p className="eyebrow red">LEARN WITH {profile.displayName}</p><h2 id="instructor-courses-heading">Courses.</h2></div></div>
     <CourseGrid courses={profile.courses} emptyTitle="No courses published yet." emptyCopy="This instructor’s courses will appear here when they are ready to join." />
   </section>
   <section className="instructorCourses" id="instructor-availability" aria-labelledby="instructor-availability-heading">
     <div className="academySectionHead"><div><p className="eyebrow red">LEARN TOGETHER</p><h2 id="instructor-availability-heading">Available times.</h2></div></div>
     <InstructorAvailabilityPanel slug={profile.slug}/>
   </section>
   <AcademyFooter />
 </main>;
}
