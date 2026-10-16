import Link from "next/link";
export function BrandsFooter() {
  return <footer className="brandsFooter"><p>Built for Freedom. Built for Independence. Built for Shooters.</p><nav aria-label="Website policies"><Link href="/legal/terms">Terms</Link><Link href="/legal/privacy">Privacy</Link><Link href="/legal/community">Community</Link><Link href="/legal/copyright">Copyright</Link></nav></footer>;
}
