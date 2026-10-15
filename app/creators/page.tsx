/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigation avoids the observed vinext client transition failure into Studio. */
import type { Metadata } from "next";
import { listPublishedElearningCourses } from "../../lib/server/academy-elearning";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import "../destination-visual.css";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators & Studio | TNGO TV",
  description: "Films, courses and official channels. Bring your work to TNGO and enter your creator workspace.",
};

export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  let activeSlugs: string[] = [];
  let classes: Awaited<ReturnType<typeof listPublishedElearningCourses>> = [];
  try { activeSlugs = (await getVerifiedFoundingBrandChannels()).map(channel => channel.slug); }
  catch { /* Do not link visitors to channels whose public status cannot be verified. */ }
  try { classes = await listPublishedElearningCourses(); }
  catch { classes = []; }
  return <><AgeGateBoundary /><SiteHeader /><main className="destinationPage creatorDestination visualDestination">
    <section className="creatorFilmHero">
      <div className="filmHeroCopy"><p className="eyebrow">TNGO CREATORS</p><h1>GIVE YOUR<br />STORY A<br /><em>SCREEN.</em></h1><p>For the filmmakers, instructors and brands with something worth sharing.</p><div className="destinationActions"><a className="primary" href="/enquire?intent=creator">Pitch your idea ↗</a><a className="ghost" href="#studio">Enter your Studio</a></div><p className="heroFootnote">Independent films. Lasting knowledge. Official channels.</p></div>
      <a className="creatorFilmArtwork" href="/watch" aria-label="Watch Carbon Hunter from the official Hardy Rifles channel"><img src="/hardy/carbon-hunter-poster.jpg" alt="Hikers crossing a mountain ridge in Carbon Hunter" width="676" height="1280" fetchPriority="high" /><span className="filmArtworkCaption"><span className="eyebrow">ON TNGO · OFFICIAL HARDY RIFLES FILM</span><strong>CARBON HUNTER</strong><span className="artworkPlay">Watch the film <b aria-hidden="true">▶</b></span></span></a>
    </section>
    <nav className="destinationNav" aria-label="Creators page"><a href="#offering">Your work</a><a href="#classes">Classes</a><a href="#studio">Studio workspaces</a><a href="#joining">How to join</a><a href="#terms">Rights & terms</a></nav>
    <section className="destinationSection" id="offering"><div className="destinationSectionHead"><div><p className="eyebrow red">A HOME FOR YOUR WORK</p><h2>MAKE IT YOURS.</h2></div><p>A film, a course or a channel. Start with what you do best.</p></div><div className="contributionRows">
      <article><span className="destinationNumber">01 / FILMMAKERS</span><div><h3>Stories worth staying for.</h3><p>Pitch a film, interview or original series. Show us your point of view and the work behind it.</p></div><a href="/enquire?intent=creator">Pitch a film ↗</a></article>
      <article><span className="destinationNumber">02 / INSTRUCTORS</span><div><h3>Pass on what you know.</h3><p>Turn your experience into a course. Build lessons in Course Studio and submit them for review.</p><p><a href="/academy">Explore Academy ↗</a></p></div><a href="/enquire?intent=teaching">Discuss teaching →</a></article>
      <article><span className="destinationNumber">03 / BRANDS</span><div><h3>A channel of your own.</h3><p>Official films and product stories under your verified identity, clearly separate from independent editorial.</p><p><a href="/brands">See official channels ↗</a></p></div><a href="/enquire?intent=brand">Discuss a brand channel →</a></article>
    </div><div className="creatorChannelExamples">{activeSlugs.includes("pof-usa") && <a href="/brands/pof-usa"><img src="/brands/pof/media/pof-compact-rifle-sunset.webp" alt="POF USA rifle photographed at sunset" width="1080" height="1080" loading="lazy" /><span><small>OFFICIAL CHANNEL · BRAND-SUPPLIED CONTENT</small><strong>POF USA</strong><span>Explore the channel ↗</span></span></a>}{activeSlugs.includes("archon-firearms") && <a href="/brands/archon-firearms"><img src="/brands/archon/media/archon-pistol-lineup-red.webp" alt="Archon pistol lineup under red studio lighting" width="1800" height="1200" loading="lazy" /><span><small>OFFICIAL CHANNEL · BRAND-SUPPLIED CONTENT</small><strong>ARCHON FIREARMS</strong><span>Explore the channel ↗</span></span></a>}</div></section>
    <section className="destinationSection" id="classes"><div className="destinationSectionHead"><div><p className="eyebrow red">ACADEMY</p><h2>PUBLISHED CLASSES.</h2></div><p>A class is listed here only when its published Academy course is the public Odoo eLearning record.</p></div>{classes.length === 0 ? <p>No published class is on the Odoo eLearning record yet.</p> : <div className="contributionRows">{classes.map(course => <article key={course.id}><span className="destinationNumber">CLASS</span><div><h3>{course.title}</h3><p>Published on Academy from the Odoo eLearning course record.</p></div><a href={"/academy/courses/" + encodeURIComponent(course.slug)}>View course ↗</a></article>)}</div>}</section>
    <section className="destinationSection studioDestination" id="studio"><div className="destinationSectionHead"><div><p className="eyebrow">TNGO STUDIO</p><h2>YOUR NEXT CUT<br />STARTS HERE.</h2></div><p>Already a contributor? Sign in with the account invited to your channel or course workspace.</p></div><div className="studioChoices">
      <article><p className="eyebrow">FILMS & OFFICIAL CHANNELS</p><h3>Channel Studio</h3><p>Your channel identity, media library, rights information and team. Prepare content and distribution plans for review.</p><a className="primary" href="/channel-studio">Open Channel Studio →</a></article>
      <article><p className="eyebrow">INSTRUCTORS & EDUCATION</p><h3>Course Studio</h3><p>Your curriculum, lessons, course artwork and pricing. Bring the course together before submitting it for approval.</p><a className="primary" href="/course-studio">Open Course Studio →</a></article>
    </div><p className="destinationNote">Studio access is invitation and role controlled. A viewer account does not create a creator workspace. Drafts stay private until approved for release.</p></section>
    <section className="destinationSection" id="joining"><p className="eyebrow red">START THE CONVERSATION</p><h2>WHAT ARE YOU MAKING?</h2><ol className="destinationSteps"><li><h3>Show us your work.</h3><p>Send a viewing link, your idea and the audience it’s for. Instructors: include your relevant experience.</p></li><li><h3>Agree the details.</h3><p>Discuss suitability, rights and commercial terms. A pitch is an enquiry, not a publishing agreement.</p></li><li><h3>Make it ready.</h3><p>Once invited, prepare your work in Studio. Human review comes before publication.</p></li></ol><a className="primary" href="/enquire?intent=creator">Contact the creator team →</a></section>
    <section className="destinationSection destinationLight compactTerms" id="terms"><p className="eyebrow">RIGHTS & COMMERCIAL TERMS</p><h2>YOUR WORK. CLEAR TERMS.</h2><div className="destinationColumns"><article><h3>Rights agreed.</h3><p>Ownership, licensing, exclusivity and commissions belong in your agreement. Confirm permissions for footage, music and people.</p></article><article><h3>Earnings agreed.</h3><p>Sales, sponsorship, revenue shares, fees and payouts need individual terms. Live payments are not open yet.</p></article><article><h3>Independence intact.</h3><p>Sponsorship and brand content are identified. Commercial relationships never buy a favourable editorial verdict.</p></article></div></section>
    <footer><a href="/">TNGO TV · Home</a><a href="/shooting-sports">Explore Shooting Sports →</a><span>Built for Freedom. Built for Independence. Built for Shooters.</span></footer>
  </main></>;
}
