export default function AcademyStudio() {
  return <main className="operationsWorkspace">
    <h1>Academy</h1>
    <p>Manage courses, lessons and the artwork displayed across the Academy.</p>
    <div className="operationsWorkspaceLinks">
      <a href="/course-studio"><h2>Class paywalls</h2><p>Open Pricing &amp; sales to turn a class paywall on or off, including published classes.</p><span>Manage paywalls ↗</span></a>
      <a href="/course-studio"><h2>Courses & lessons</h2><p>Open Course Studio to work on course content, uploads and review.</p><span>Open Course Studio ↗</span></a>
      <a href="/studio/academy-layout"><h2>Artwork & banners</h2><p>Choose placements, upload artwork and manage approved Academy banners.</p><span>Manage artwork →</span></a>
    </div>
  </main>;
}
