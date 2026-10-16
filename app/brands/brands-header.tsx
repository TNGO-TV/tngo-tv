"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { AccountNavigation } from "../account/account-panel";
export function BrandsHeader() {
  const path = usePathname();
  const channel = path !== "/brands";
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = channel ? [["Home", "/"], ["Watch", "/watch"], ["Brands", "/brands"], ["Academy", "/academy"], ["Community", "/account/community"]] : [["Watch", "/watch"], ["Academy", "/academy"], ["News", "/news"], ["Shop", "/shop"]];
  return <header className={"brandsHeader " + (channel ? "brandsHeader--channel" : "brandsHeader--directory")} onKeyDown={event => { if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); } }}>
    <Link className="brandsHome" href="/" aria-label="TNGO home"><img className="brandsWordmark" src="/branding/tngo-white.png" alt="TNGO" /><img className="brandsMark" src="/branding/tngo-icon.png" alt="" /></Link>
    <nav id="brands-navigation" className={open ? "isOpen" : ""} aria-label="Brands navigation" onClick={() => setOpen(false)}>{links.map(([label, href]) => <Link href={href} key={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>
    {channel && <><Link className="brandsSearch" href="/brands#brand-search" aria-label="Browse brands"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg><span>Search</span></Link><div className="brandsAccount"><AccountNavigation /></div></>}
    <button ref={toggle} className="brandsMenu" type="button" aria-expanded={open} aria-controls="brands-navigation" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
  </header>;
}
