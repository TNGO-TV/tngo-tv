"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { DEMO_TOURS, type DemoAudience, type DemoField } from "../../lib/domain/demo-tours";

type Values = Record<string, string | string[]>;

const text = (values: Values, key: string) => { const v = values[key]; return typeof v === "string" ? v : ""; };
const list = (values: Values, key: string) => { const v = values[key]; return Array.isArray(v) ? v : []; };
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "your-name";
const hex = (value: string) => /^#[0-9a-f]{6}$/i.test(value) ? value : "#C5DA20";

export function DemoExperience({ audience }: { audience: DemoAudience }) {
  const tour = DEMO_TOURS[audience];
  const [values, setValues] = useState<Values>(() => ({ ...tour.defaults }));
  const [step, setStep] = useState(0);
  const [touring, setTouring] = useState(true);
  const previewRef = useRef<HTMLDivElement>(null);
  const objectUrls = useRef<string[]>([]);
  const current = tour.steps[step];
  const activeSection = touring ? current.section : null;

  useEffect(() => () => { for (const url of objectUrls.current) URL.revokeObjectURL(url); }, []);
  useEffect(() => {
    if (!activeSection || !previewRef.current) return;
    const target = previewRef.current.querySelector<HTMLElement>(`[data-section="${activeSection}"]`);
    target?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }, [activeSection]);

  const set = (key: string, value: string | string[]) => setValues(previous => ({ ...previous, [key]: value }));
  const setImage = (key: string, file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file); // stays in this browser tab; never uploaded
    objectUrls.current.push(url);
    set(key, url);
  };
  const allFields = useMemo(() => {
    const seen = new Set<string>();
    return tour.steps.flatMap(s => s.fields ?? []).filter(f => !seen.has(f.key) && seen.add(f.key));
  }, [tour]);

  const focus = (section: string) => activeSection === section ? " demoFocus" : "";
  const style = { "--demo-accent": hex(text(values, "accent")) } as CSSProperties;

  return (
    <div className="demoShell" style={style}>
      <aside className="demoPanel" aria-label={touring ? "Guided tour" : "Edit your demo"}>
        <p className="demoNotice">Demo · nothing you enter is saved, uploaded or published.</p>
        {touring ? <>
          <div className="demoProgress" aria-hidden="true">{tour.steps.map((s, i) => <i key={s.id} className={i <= step ? "on" : ""} />)}</div>
          <p className="demoStepCount">Step {step + 1} of {tour.steps.length}</p>
          <h2 className="demoStepTitle" aria-live="polite">{current.title}</h2>
          <p className="demoStepBody">{current.body}</p>
          {current.fields?.map(field => <Field key={field.key} field={field} values={values} set={set} setImage={setImage} />)}
          {current.tip && <p className="demoTip">{current.tip}</p>}
          <div className="demoNav">
            <button type="button" className="demoGhost" onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0}>Back</button>
            {step < tour.steps.length - 1
              ? <button type="button" className="demoPrimary" onClick={() => setStep(s => s + 1)}>Next</button>
              : <button type="button" className="demoPrimary" onClick={() => setTouring(false)}>Explore freely</button>}
          </div>
          <button type="button" className="demoSkip" onClick={() => setTouring(false)}>Skip the tour and explore</button>
        </> : <>
          <h2 className="demoStepTitle">Make it yours</h2>
          <p className="demoStepBody">Change anything below and the preview updates as you type.</p>
          {allFields.map(field => <Field key={field.key} field={field} values={values} set={set} setImage={setImage} />)}
          <button type="button" className="demoGhost demoRestart" onClick={() => { setStep(0); setTouring(true); }}>Restart the guided tour</button>
        </>}
        <div className="demoCta">
          <Link className="demoPrimary" href={tour.cta.href}>{tour.cta.label}</Link>
          <small>{tour.cta.note}</small>
        </div>
      </aside>

      <div className="demoPreview" ref={previewRef} aria-label="Live preview">
        <div className="demoBrowser" aria-hidden="true"><i /><i /><i /><span>tngo.tv/{audience === "brand" ? "brands" : audience === "creator" ? "creators" : audience === "instructor" ? "instructors" : ""}{audience === "advertiser" ? "" : "/" + slug(text(values, "name"))}</span></div>
        {audience === "brand" && <BrandPreview values={values} focus={focus} />}
        {audience === "creator" && <CreatorPreview values={values} focus={focus} />}
        {audience === "instructor" && <InstructorPreview values={values} focus={focus} />}
        {audience === "advertiser" && <AdvertiserPreview values={values} focus={focus} />}
        {audience !== "advertiser" && <>
          <SeoPreview className={focus("seo")} name={text(values, "name")} kind={audience} description={text(values, "tagline") || text(values, "bio") || text(values, "headline")} />
          <EmbedPreview className={focus("embed")} name={text(values, "name")} kind={audience} website={text(values, "website")} />
        </>}
      </div>
    </div>
  );
}

function Field({ field, values, set, setImage }: { field: DemoField; values: Values; set: (k: string, v: string | string[]) => void; setImage: (k: string, f: File | undefined) => void }) {
  const id = `demo-${field.key}`;
  if (field.kind === "text") return <label className="demoField" htmlFor={id}><span>{field.label}</span>
    <input id={id} value={text(values, field.key)} maxLength={field.max} placeholder={field.placeholder} onChange={e => set(field.key, e.target.value)} /></label>;
  if (field.kind === "textarea") return <label className="demoField" htmlFor={id}><span>{field.label}</span>
    <textarea id={id} rows={3} value={text(values, field.key)} maxLength={field.max} placeholder={field.placeholder} onChange={e => set(field.key, e.target.value)} /></label>;
  if (field.kind === "colour") return <label className="demoField demoColour" htmlFor={id}><span>{field.label}</span>
    <input id={id} type="color" value={hex(text(values, field.key))} onChange={e => set(field.key, e.target.value)} /></label>;
  if (field.kind === "image") return <label className="demoField" htmlFor={id}><span>{field.label}</span>
    <input id={id} type="file" accept="image/*" onChange={e => setImage(field.key, e.target.files?.[0])} /><small>{field.hint}. It stays on your device.</small></label>;
  if (field.kind === "choice") return <fieldset className="demoField demoChoice"><legend>{field.label}</legend>
    {field.options.map(option => <label key={option}><input type="radio" name={id} checked={text(values, field.key) === option} onChange={() => set(field.key, option)} />{option}</label>)}</fieldset>;
  const items = list(values, field.key);
  return <fieldset className="demoField"><legend>{field.label}</legend>
    {Array.from({ length: field.count }, (_, i) => <input key={i} aria-label={`${field.label} ${i + 1}`} value={items[i] ?? ""} maxLength={field.max} placeholder={`${field.placeholder} ${i + 1}`}
      onChange={e => { const next = [...items]; next[i] = e.target.value; set(field.key, next); }} />)}</fieldset>;
}

function Section({ name, focus, children, className = "" }: { name: string; focus: (s: string) => string; children: ReactNode; className?: string }) {
  return <section data-section={name} className={`demoSection ${className}${focus(name)}`}>{children}</section>;
}
const Banner = ({ src, label }: { src: string; label: string }) => src
  ? <div className="demoBanner" style={{ backgroundImage: `url("${src}")` }} role="img" aria-label={label} />
  : <div className="demoBanner demoBannerEmpty"><span>Your banner photo</span></div>;
const Avatar = ({ src, name, round }: { src: string; name: string; round?: boolean }) => <span className={`demoAvatar${round ? " round" : ""}`}>
  {/* eslint-disable-next-line @next/next/no-img-element -- local preview of a file that never leaves the device */}
  {src ? <img src={src} alt="" /> : <b>{(name.trim()[0] ?? "Y").toUpperCase()}</b>}</span>;
const Films = ({ titles }: { titles: string[] }) => <div className="demoFilms">{titles.map((t, i) => <article key={i}><div><span>▶</span></div><b>{t || "Film title"}</b></article>)}</div>;

function BrandPreview({ values, focus }: { values: Values; focus: (s: string) => string }) {
  const name = text(values, "name") || "Your Brand";
  return <div className="demoPage">
    <Section name="banner" focus={focus}><Banner src={text(values, "banner")} label={`${name} banner`} /></Section>
    <Section name="header" focus={focus}><Section name="identity" focus={focus} className="demoIdentity">
      <Avatar src={text(values, "logo")} name={name} />
      <div><h3>{name} <span className="demoVerified" title="Verified official channel">✔</span></h3><p>{text(values, "tagline")}</p></div>
    </Section></Section>
    <Section name="actions" focus={focus} className="demoActions"><span>Watch Videos</span><span>About</span><span>Contact</span><span className="demoAccentButton">Shop Now ↗</span><small>{text(values, "website")}</small></Section>
    <Section name="films" focus={focus}><h4>Feature Videos</h4><Films titles={list(values, "films")} /><p className="demoMore">Full media library →</p></Section>
    <Section name="photos" focus={focus}><h4>Photographs</h4><div className="demoPhotos"><i /><i /><i /></div></Section>
    <Section name="contact" focus={focus}><h4>Contact {name}</h4><div className="demoChips">{list(values, "enquiries").filter(Boolean).map((e, i) => <span key={i}>{e}</span>)}</div><small>Your team&rsquo;s email addresses are never shown.</small></Section>
  </div>;
}

function CreatorPreview({ values, focus }: { values: Values; focus: (s: string) => string }) {
  const name = text(values, "name") || "Your Name";
  return <div className="demoPage">
    <Section name="banner" focus={focus}><Banner src={text(values, "banner")} label={`${name} banner`} /></Section>
    <Section name="header" focus={focus}><Section name="identity" focus={focus} className="demoIdentity">
      <Avatar src={text(values, "avatar")} name={name} round />
      <div><h3>{name}</h3><small className="demoHandle">{text(values, "handle")}</small><p>{text(values, "bio")}</p></div>
    </Section></Section>
    <Section name="films" focus={focus}><h4>Films</h4><Films titles={list(values, "films")} />
      <p className="demoStatus"><span>Uploaded</span>→<span>Rights confirmed</span>→<span>Reviewed</span>→<span className="on">Live</span></p></Section>
    <Section name="collab" focus={focus}><h4>Brand collaborations</h4>
      <div className="demoCollab"><b>{list(values, "films")[0] || "Your film"}</b><span>submitted to</span><b>{text(values, "brand") || "a brand"}</b><span className="demoPill">Awaiting brand approval</span></div>
      <small>Approved films appear on the brand&rsquo;s channel, credited to you and labelled as sponsored where they are.</small></Section>
  </div>;
}

function InstructorPreview({ values, focus }: { values: Values; focus: (s: string) => string }) {
  const name = text(values, "name") || "Your Name";
  const price = Number(text(values, "price"));
  return <div className="demoPage">
    <Section name="header" focus={focus}><Section name="identity" focus={focus} className="demoIdentity demoInstructor">
      <Avatar src={text(values, "avatar")} name={name} round />
      <div><h3>{name} <span className="demoVerified" title="Verified instructor">✔</span></h3><p>{text(values, "headline")}</p><small>TNGO Academy instructor</small></div>
    </Section></Section>
    <Section name="course" focus={focus}><div className="demoCourse"><div className="demoCourseCover"><span>{text(values, "level")}</span></div>
      <div><h4>{text(values, "course") || "Course title"}</h4><ol>{list(values, "lessons").map((l, i) => <li key={i}><span>{i + 1}</span>{l || `Lesson ${i + 1}`}</li>)}</ol></div></div></Section>
    <Section name="price" focus={focus} className="demoPrice"><b>{Number.isFinite(price) && price > 0 ? `USD ${price.toFixed(2)}` : "Free"}</b><span className="demoAccentButton">Enrol now</span><small>Secure card payment · receipt by email</small></Section>
    <Section name="bookings" focus={focus}><h4>Book a session with {name.split(" ")[0]}</h4>
      <div className="demoSlots">{["Mon 09:00", "Mon 11:00", "Tue 14:00", "Wed 10:00", "Thu 15:00", "Fri 09:00"].map((s, i) => <span key={s} className={i === 2 ? "on" : ""}>{s}</span>)}</div></Section>
  </div>;
}

function AdvertiserPreview({ values, focus }: { values: Values; focus: (s: string) => string }) {
  const name = text(values, "name") || "Your Company";
  const placement = text(values, "placement");
  const creative = <div className="demoAd"><span className="demoSponsored">Sponsored</span><Avatar src={text(values, "logo")} name={name} />
    <div><b>{name}</b><p>{text(values, "message")}</p></div><span className="demoAccentButton">Visit {text(values, "website") || "website"} ↗</span></div>;
  return <div className="demoPage">
    <Section name="header" focus={focus}><div className="demoSiteTop"><b>TNGO TV</b><span>Watch</span><span>Brands</span><span>Academy</span></div></Section>
    <Section name="placement" focus={focus}>
      <h4>{placement === "Homepage partner" ? "TNGO homepage" : placement === "Channel sponsor" ? "A TNGO channel page" : "A TNGO show"}</h4>
      <div className="demoPlacement">
        <div className="demoPlacementMedia"><span>{placement === "Show sponsor" ? "▶ Episode 1" : placement === "Channel sponsor" ? "Channel banner" : "Featured films"}</span></div>
        <Section name="creative" focus={focus}>{creative}</Section>
      </div>
    </Section>
    <Section name="billing" focus={focus}><h4>Your invoice</h4>
      <table className="demoInvoice"><tbody><tr><td>{placement} sponsorship</td><td>Agreed price</td></tr><tr><td>Payment</td><td>Card · paid</td></tr><tr><td>Invoice &amp; receipt</td><td>In your account</td></tr></tbody></table></Section>
  </div>;
}

function SeoPreview({ className, name, kind, description }: { className: string; name: string; kind: DemoAudience; description: string }) {
  const path = kind === "brand" ? "brands" : kind === "creator" ? "creators" : "instructors";
  return <section data-section="seo" className={`demoSection demoSeo${className}`}>
    <h4>In search results</h4>
    <div className="demoSerp"><small>tngo.tv › {path} › {slug(name)}</small><b>{name || "Your name"} {kind === "brand" ? "Official Channel" : kind === "creator" ? "· Creator" : "· Instructor"} | TNGO TV</b><p>{(description || "Your introduction appears here.").slice(0, 155)}</p></div>
    <ul><li>Page title and description</li><li>Permanent web address</li><li>Listed in the TNGO sitemap</li></ul>
  </section>;
}

function EmbedPreview({ className, name, kind, website }: { className: string; name: string; kind: DemoAudience; website: string }) {
  return <section data-section="embed" className={`demoSection demoEmbed${className}`}>
    <h4>On your website <span className="demoPill">Premium</span></h4>
    <div className="demoOwnSite"><div className="demoBrowser small"><i /><i /><i /><span>{website || `www.${slug(name)}.com`}</span></div>
      <div className="demoOwnSiteBody"><b>{name || "Your site"}</b><div className="demoEmbedPlayer"><span>▶</span><small>TNGO player</small></div></div></div>
    <code>{`<iframe src="https://tngo.tv/embed/${kind}/${slug(name)}" allow="fullscreen"></iframe>`}</code>
  </section>;
}
