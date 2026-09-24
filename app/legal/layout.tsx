import Link from "next/link";
import "./legal.css";
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return <main className="legalPage"><nav aria-label="Policy navigation"><Link href="/">TNGo home</Link><Link href="/legal">All policies</Link></nav>{children}</main>;
}
