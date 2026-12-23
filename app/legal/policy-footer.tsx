"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Glyph } from "../ui/glyph";
import { NewsSignup } from "./news-signup";
import "./legal.css";

// These pages ask for their own details. A second email field under them would be mistaken for part of the form.
const OWN_FORM = /^\/(sign-up|sign-in|activate|invite|welcome|account|shop|store|studio)(\/|$)/;

export function PolicyFooter() {
  const pathname = usePathname();
  if (pathname === "/social" || pathname?.startsWith("/social/")) return null;
  return (
    <>
      {!OWN_FORM.test(pathname ?? "") && <NewsSignup />}
      <footer className="legalFooter">
        <div className="legalFooterInner">
          <div className="legalFooterTop">
            <Link href="/" aria-label="TNGO home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/branding/tngo-white-160.webp" alt="TNGO" width={100} height={40} />
            </Link>
            <nav aria-label="Explore TNGO">
              <Link href="/watch">Watch</Link>
              <Link href="/academy">Academy</Link>
              <Link href="/news">News</Link>
              <Link href="/calendar">Events</Link>
              <Link href="/shop">Shop</Link>
              <Link href="/brands">Partners</Link>
            </nav>
          </div>
          <div className="legalFooterDetails">
            <section>
              <h2>Who we are</h2>
              <p>
                TNGO TV is an independent media platform for firearms, hunting and adventure. Watch
                live competitions, explore brand channels and learn from instructors at TNGO
                Academy.
              </p>
              <Link href="/advertise">
                Advertise with us <Glyph name="right" />
              </Link>
            </section>
            <div className="legalFooterActions">
              <Link href="/sign-up">Sign Up</Link>
              <Link href="/sign-in">Log in</Link>
            </div>
            <section>
              <h2>Contact</h2>
              <p>
                For streaming help, account questions and customer service, contact the TNGO TV
                team.
              </p>
              <Link href="/contact" aria-label="Contact">
                Contact us <Glyph name="right" />
              </Link>{" "}
              <Link href="/contact#support">
                Get support <Glyph name="right" />
              </Link>
            </section>
          </div>
          <div className="legalFooterTop">
            <span>© 2026 TNGO TV, LLC · All rights reserved · 18+</span>
            <nav aria-label="Website policies">
              <Link href="/legal/privacy">Privacy Policy</Link>
              <Link href="/legal/terms">Terms of Use</Link>
              <Link href="/account/settings#settings-privacy">Your Privacy Choices</Link>
            </nav>
          </div>
        </div>
      </footer>
    </>
  );
}
