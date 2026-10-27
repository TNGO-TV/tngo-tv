import {odooEnabled} from '../../../lib/server/odoo-enabled';
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedInstructorProfile } from "../../../lib/server/instructor-public-profiles";
import { CourseFilmRow, Media } from "../../academy/_ui/media";
import InstructorAvailabilityPanel from "./availability-panel";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
 const profile = await getPublishedInstructorProfile((await params).slug);
 return profile ? { title: `${profile.displayName} | Instructor | TNGO Academy`, alternates: { canonical: profile.profilePath } } : {};
}
export default async function InstructorPage({ params }: Props) {
 const profile = await getPublishedInstructorProfile((await params).slug);
 if (!profile) notFound();
 return <main className="taPage instructorPage" data-academy="instructor">
   <section className="taHero" aria-labelledby="instructor-name">
     <Media />
     <div className="taHeroBar">
       <h1 id="instructor-name">{profile.displayName}</h1>
       <nav className="taActions" aria-label="Instructor profile"><a className="taBtn" href="#instructor-courses">Courses</a>{odooEnabled()&&<><a className="taBtn isGhost" href="#instructor-availability">Book</a><Link className="taBtn isGhost" href={"/shop/instructor/" + encodeURIComponent(profile.slug)}>Shop</Link></>}</nav>
     </div>
   </section>
   <section className="taSection" id="instructor-courses" aria-labelledby="instructor-courses-heading">
     <header className="taHead"><h2 id="instructor-courses-heading">Courses by {profile.displayName}</h2></header>
     <CourseFilmRow courses={profile.courses} grid />
   </section>
   {odooEnabled()&&<section className="taSection" id="instructor-availability" aria-labelledby="instructor-availability-heading">
     <header className="taHead"><h2 id="instructor-availability-heading">Available times</h2></header>
     <InstructorAvailabilityPanel slug={profile.slug}/>
   </section>}
 </main>;
}
