'use client';
import type {ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {TvFocus} from '../watch/tv-focus';
import {SiteHeader} from '../site-header';
const destinations=[['/','Home'],['/watch','Watch'],['/brands','Brands'],['/academy','Academy'],['/news','News'],['/account','Account']] as const;
/** Existing Foundations header and icon assets, scoped to access/account screens. */
export function BetaShell({children,account=false}:{children:ReactNode;account?:boolean}){const path=usePathname();return <div id="beta-access-root" className={`betaShell${account?' betaShellAccount':''}`}><SiteHeader foundations/>{account&&<nav className="betaAccountTabs" aria-label="Browse TNGO">{destinations.slice(0,5).map(([href,label])=><a data-tv-focus="" href={href} key={href}>{label}</a>)}</nav>}{children}<nav className="betaBottomBar" aria-label="Primary navigation">{destinations.map(([href,label])=><a data-tv-focus="" href={href} key={href} aria-current={(href==='/'?path===href:path.startsWith(href))?'page':undefined}><span className="betaIcon" style={{maskImage:`url(/branding/foundations/${label.toLowerCase()}.png)`}} aria-hidden="true"/>{label}</a>)}</nav><TvFocus rootId="beta-access-root"/></div>;}
