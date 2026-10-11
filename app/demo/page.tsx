import Link from "next/link";
import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { DEMO_AUDIENCES, DEMO_TOURS } from "../../lib/domain/demo-tours";
import "./demo.css";

export const metadata: Metadata = {
  title: "See your page on TNGO | TNGO TV",
  description: "Try TNGO before you join. Build a sample brand channel, creator channel, instructor course or sponsorship and see exactly how it looks.",
  alternates: { canonical: "/demo" },
};

const blurbs = {
  brand: "Your official channel: banner, logo, featured films, photos and Shop Now.",
  creator: "Your channel, your films, and collaborations with brands.",
  instructor: "Your Academy profile, a course with lessons, pricing and bookings.",
  advertiser: "Sponsor the homepage, a channel or a show, with simple billing.",
} as const;

export default function DemoHub() {
  return <><SiteHeader /><main className="demoHub">
    <header><p className="demoEyebrow">TRY IT BEFORE YOU JOIN</p><h1>See your page on TNGO</h1>
      <p>Pick who you are. A short guided tour builds a sample page as you type. You can skip the tour at any time, and nothing you enter is saved.</p></header>
    <div className="demoHubGrid">{DEMO_AUDIENCES.map(audience => { const tour = DEMO_TOURS[audience]; return <Link key={audience} href={tour.path} className="demoHubCard">
      <small>{tour.label.toUpperCase()}</small><h2>{tour.headline}</h2><p>{blurbs[audience]}</p><span>Start the demo →</span></Link>; })}</div>
  </main></>;
}
