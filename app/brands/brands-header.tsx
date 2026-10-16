"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { AccountNavigation, useCustomerSessionEnabled } from "../account/account-panel";
export function BrandsHeader() {
  const path = usePathname();
  const sessionEnabled = useCustomerSessionEnabled();
  const channel = path !== "/brands";
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const links = channel ? [["Home", "/"], ["Watch", "/watch"], ["Brands", "/brands"], ["Academy", "/academy"], ["Community", "/account/community"]] : [["Watch", "/watch"], ["Academy", "/academy"], ["News", "/news"], ["Shop", "/shop"]];
  return <header className={"brandsHeader " + (channel ? "brandsHeader--channel" : "brandsHeader--directory")} onKeyDown={event => { if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); } }}>
    <Link className="brandsHome" href="/" aria-label="TNGO home"><img className="brandsWordmark" src="/branding/tngo-white.png" alt="TNGO" /><img className="brandsMark" src="/branding/tngo-icon.png" alt="" /></Link>
    <nav id="brands-navigation" className={open ? "isOpen" : ""} aria-label="Brands navigation" onClick={() => setOpen(false)}>{links.map(([label, href]) => <Link href={href} key={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>
    {channel && <><Link className="brandsSearch" href="/brands#brand-search" aria-label="Browse brands"><img width="22" height="22" src="/brands/ui/phone-search.png" alt="" /><span>Search</span></Link><div className="brandsAccount">{sessionEnabled ? <AccountNavigation /> : <><Link href="/sign-in">Sign in</Link><Link className="join" href="/sign-up">Join TNGO</Link></>}</div><nav className="brandsTvNavigation" aria-label="TV navigation">{[["search","Browse brands","/brands#brand-search"],["home","Home","/"],["films","Films","#brand-films"],["stories","Short Stories","#brand-stories"],["academy","Academy","/academy"],["brands","Brands","/brands"],["profile","Profile","/account"]].map(([icon,label,href])=><Link key={icon} href={href} aria-label={label}><img width="32" height="32" src={"/brands/ui/"+icon+".png"} alt="" /></Link>)}</nav></>}
    <button ref={toggle} className="brandsMenu" type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} aria-controls="brands-navigation" onClick={() => setOpen(!open)}><img width="22" height="22" src="/brands/ui/menu.png" alt="" /></button>
  </header>;
}
