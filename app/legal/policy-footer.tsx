import Link from "next/link";
import "./legal.css";
export function PolicyFooter() {
  return <nav className="legalFooter" aria-label="Website policies"><Link href="/legal/terms">Terms</Link><Link href="/legal/privacy">Privacy &amp; Cookies</Link><Link href="/legal/community">Community &amp; Content</Link><Link href="/legal/copyright">Copyright &amp; Reporting</Link><Link href="/legal/creators">Creator / Channel Agreement</Link><Link href="/legal">All policies</Link></nav>;
}
