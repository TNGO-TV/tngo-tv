import Link from "next/link";
import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { CHANNEL_ARTWORK_SPECS, channelArtworkTemplatePath } from "../../lib/domain/channel-studio";
import "../foundations-header.css";
import "../manufacturers/brand-channel-standard.css";
import "./setup-guide.css";

export const metadata: Metadata = {
  title: "Brand channel setup guide | TNGO TV",
  description:
    "Prepare your brand profile, three required artwork files and films for your TNGO channel.",
  alternates: { canonical: "/brand-channel-guide" },
};

const artworkNames: Record<string, string> = {
  logo_on_light: "Your logo",
  channel_hero: "Desktop banner",
  channel_hero_mobile: "Mobile banner",
};

export default function BrandChannelGuide() {
  return (
    <>
      <SiteHeader />
      <main className="brandSetupGuide">
        <header className="setupHero">
          <div className="setupHeroCopy">
            <p className="setupEyebrow">THE BRAND CHANNEL HANDBOOK</p>
            <h1>
              Your brand.
              <br />
              Ready to watch.
            </h1>
            <p className="setupLead">
              One consistent channel. Your identity, your films, your audience. Here’s what to
              prepare before you open Studio.
            </p>
            <div className="setupActions">
              <Link className="setupButton" href="/brand-studio">
                Open Brand Studio <span aria-hidden="true">↗</span>
              </Link>
              <a className="setupTextLink" href="#artwork">
                Get the artwork sizes ↓
              </a>
            </div>
            <p className="setupHeroNote">
              Already invited? Sign in with the email on your invitation.
            </p>
          </div>
          <figure className="setupChannelPreview" aria-labelledby="setup-preview-caption">
            <div className="setupPreviewTop">
              <span>YOUR CHANNEL</span>
              <span>ILLUSTRATIVE LAYOUT</span>
            </div>
            <div className="setupPreviewBanner">
              <span className="setupPreviewLabel">Brand banner · responsive crop</span>
            </div>
            <div className="setupPreviewIdentity">
              <span className="setupPreviewLogo">LOGO</span>
              <div>
                <div className="setupPreviewName">
                  <b>Your brand name</b>
                  <svg
                    className="setupPreviewVerified"
                    role="img"
                    aria-label="Gold verification mark"
                    width="8"
                    height="18"
                    viewBox="0 0 12 26"
                  >
                    <path fill="#d5ad56" d="M6 1C4 3 2 6 2 10v10h8V10c0-4-2-7-4-9Z" />
                    <path fill="#a47a2e" d="M1 21h10v4H1z" />
                    <path fill="#f6dda0" d="M4 7h1v12H4z" />
                  </svg>
                </div>
                <small>
                  Official website <span aria-hidden="true">↗</span>
                </small>
                <span className="setupPreviewSocials">
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  <i aria-hidden="true" />
                  Approved social links
                </span>
              </div>
            </div>
            <div className="setupPreviewActions">
              <span>Watch Videos</span>
              <span>About</span>
              <span>Contact</span>
              <span>
                Shop Now <span aria-hidden="true">↗</span>
              </span>
            </div>
            <div className="setupPreviewOptional">
              <span>Short-form videos</span>
              <small>Optional</small>
            </div>
            <div className="setupPreviewFilms">
              <span className="setupPreviewLabel">Feature Videos · up to three</span>
              <div aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="setupPreviewOptional">
              <span>Instructional Videos</span>
              <small>Optional · up to three</small>
            </div>
            <div className="setupPreviewOptional">
              <span>User Experiences</span>
              <small>Optional · up to three</small>
            </div>
            <div className="setupPreviewLibrary">
              Full media library <span aria-hidden="true">→</span>
            </div>
            <div className="setupPreviewPhotos">
              <span className="setupPreviewLabel">Photographs · open full image</span>
              <div aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="setupPreviewOptional">
              <span>News, launches & specials</span>
              <small>Optional · up to three</small>
            </div>
            <div className="setupPreviewFooter">
              <span>About</span>
              <span>Contact</span>
            </div>
            <figcaption id="setup-preview-caption">
              One shared page for every brand. This schematic uses placeholders; the controls shown
              here are not interactive. Empty optional sections stay hidden.
            </figcaption>
          </figure>
        </header>

        <nav className="setupNavigation" aria-label="Setup guide sections">
          <a href="#profile">
            <b>01</b> Brand details
          </a>
          <a href="#artwork">
            <b>02</b> Artwork
          </a>
          <a href="#films">
            <b>03</b> Films
          </a>
          <a href="#short-form">Portrait video</a>
          <a href="#publish">
            <b>04</b> Review & publish
          </a>
        </nav>

        <section className="setupSection setupProfile" id="profile">
          <div className="setupSectionHeading">
            <p className="setupEyebrow">01 / START WITH THE BASICS</p>
            <h2>Make it unmistakably yours.</h2>
            <p>
              In Brand Studio, open your channel’s Appearance area and save the Public channel
              profile.
            </p>
          </div>
          <div className="setupProfileList">
            <div>
              <span>01</span>
              <h3>A clear description</h3>
              <p>
                What your brand makes and what viewers can expect. Keep it factual and under 600
                characters.
              </p>
            </div>
            <div>
              <span>02</span>
              <h3>Your website and contact page</h3>
              <p>
                Use HTTPS addresses in Official contact page and Shop Now destination. The website
                appears beneath your brand name, and Shop Now opens that website.
              </p>
            </div>
            <div>
              <span>03</span>
              <h3>The right people</h3>
              <p>
                Add enquiry labels and recipient emails under Official contact routes. Visitors see
                the labels; the email addresses stay private.
              </p>
            </div>
            <div>
              <span>04</span>
              <h3>Approved social profiles</h3>
              <p>
                In Appearance, use Submit a public link to add a platform, public label and HTTPS
                profile URL. Owner-approved links appear beneath your website.
              </p>
            </div>
          </div>
        </section>

        <section className="setupSection" id="artwork">
          <div className="setupSectionHeading">
            <p className="setupEyebrow">02 / YOUR ARTWORK KIT</p>
            <h2>Three files. One recognisable channel.</h2>
            <p>
              Start with these required assets. Upload them in Appearance with a short description
              of what each image shows.
            </p>
          </div>
          <div className="setupDisplayContract">
            <h3>Upload size and display crop are different.</h3>
            <p>
              The dimensions below describe your upload files. The public banner fills a centred
              frame: 24:7 above 900 CSS pixels, 16:7 above 600 through 900, and 4:3 at 600 and
              below. The image keeps its proportions and crops at the edges to fill that frame. At
              mobile widths, a mobile banner is used when available; otherwise the desktop image is
              cropped into the mobile frame.
            </p>
            <p>
              Keep the main subject near the centre and review every screen size. The template’s
              marked safe area is a composition guide, not a guarantee that everything inside it
              survives each crop. Logos are fitted in full beneath the banner, beside the name and
              gold verification mark; the website and approved social links follow.
            </p>
          </div>
          <div className="setupArtworkCards">
            {CHANNEL_ARTWORK_SPECS.filter((spec) => spec.required).map((spec) => (
              <article className="setupAsset" key={spec.slot}>
                <div
                  className={`setupAssetCanvas setupAssetCanvas-${spec.slot}`}
                  aria-hidden="true"
                >
                  <div style={{ aspectRatio: `${spec.width} / ${spec.height}` }}>
                    <span
                      style={{
                        width: `${(spec.safeWidth / spec.width) * 100}%`,
                        height: `${(spec.safeHeight / spec.height) * 100}%`,
                      }}
                    >
                      {spec.slot === "logo_on_light" ? "YOUR LOGO" : "SAFE AREA"}
                    </span>
                  </div>
                </div>
                <div className="setupAssetBody">
                  <p className="setupAssetTag">REQUIRED</p>
                  <h3>{artworkNames[spec.slot]}</h3>
                  <p className="setupDimensions">
                    {spec.width} × {spec.height}
                    <small>pixels · width × height</small>
                  </p>
                  <p className="setupAssetFormat">
                    {spec.formatLabel} · up to {spec.maxBytes / (1024 * 1024)} MiB
                  </p>
                  <p className="setupSafeArea">
                    Safe area: {spec.safeWidth} × {spec.safeHeight} px
                  </p>
                  <a
                    href={channelArtworkTemplatePath(spec.slot)}
                    download={`tngo-${spec.slot.replaceAll("_", "-")}-template.svg`}
                  >
                    Download SVG template <span aria-hidden="true">↓</span>
                    <span className="setupSrOnly"> for {artworkNames[spec.slot]}</span>
                  </a>
                </div>
              </article>
            ))}
          </div>
          <aside className="setupArtworkNote">
            <b>Prepare for the displayed crop.</b>
            <p>
              Use a genuine transparent logo and clean banner photographs without text or badges.
              Supply the required portrait mobile file, allowing for its centred 4:3 display crop.
              Review the resulting page before publication; the upload template alone cannot confirm
              that a subject remains visible.
            </p>
          </aside>
          <details className="setupReference">
            <summary>
              <span>
                Optional artwork<small>Alternate logos, film covers and social images</small>
              </span>
              <span className="setupExpand" aria-hidden="true">
                +
              </span>
            </summary>
            <div className="setupOptionalAssets">
              {CHANNEL_ARTWORK_SPECS.filter((spec) => !spec.required).map((spec) => (
                <article className="setupOptionalAsset" key={spec.slot}>
                  <div className="setupOptionalAssetHeading">
                    <h3>{spec.title}</h3>
                    <span>Optional</span>
                  </div>
                  <p className="setupOptionalDimensions">
                    {spec.width} × {spec.height}
                    <small>pixels · width × height</small>
                  </p>
                  <dl className="setupOptionalFacts">
                    <div>
                      <dt>Safe area</dt>
                      <dd>
                        {spec.safeWidth} × {spec.safeHeight} px
                      </dd>
                    </div>
                    <div>
                      <dt>File format</dt>
                      <dd>{spec.formatLabel}</dd>
                    </div>
                    <div>
                      <dt>Maximum size</dt>
                      <dd>{spec.maxBytes / (1024 * 1024)} MiB</dd>
                    </div>
                  </dl>
                  <a
                    href={channelArtworkTemplatePath(spec.slot)}
                    download={`tngo-${spec.slot.replaceAll("_", "-")}-template.svg`}
                  >
                    Download SVG template <span aria-hidden="true">↓</span>
                    <span className="setupSrOnly"> for {spec.title}</span>
                  </a>
                </article>
              ))}
            </div>
            <p>
              Each template shows the upload canvas and centred composition guide. Banner templates
              also mark the labelled display crops. Replace the template layer with your own artwork
              before uploading; review the actual page at each screen size.
            </p>
          </details>
        </section>

        <section className="setupSection setupFilmSection" id="films">
          <div className="setupSectionHeading">
            <p className="setupEyebrow">03 / BUILD YOUR LIBRARY</p>
            <h2>Give every film a reason to play.</h2>
            <p>
              Choose up to three Featured Videos and three Instructional Videos for your channel.
              Adding a fourth selection returns the oldest to your public library. If you don’t
              choose instructional videos, that section stays hidden.
            </p>
          </div>
          <div className="setupFilmGrid">
            <article>
              <span className="setupMiniNumber">01</span>
              <h3>Name it clearly</h3>
              <p>Supply a useful title and a short synopsis. Explain what the viewer will see.</p>
            </article>
            <article>
              <span className="setupMiniNumber">02</span>
              <h3>Keep versions together</h3>
              <p>
                Upload in Brand Studio’s Content area, then choose a video type. Keep short edits
                and alternate exports together; keep separate episodes separate.
              </p>
            </article>
            <article>
              <span className="setupMiniNumber">03</span>
              <h3>Confirm the rights</h3>
              <p>
                Confirm permission for the footage, music and artwork. Preserve the real media type
                and orientation.
              </p>
            </article>
          </div>
        </section>

        <section
          className="setupSection setupOptionalContent"
          aria-labelledby="setup-optional-heading"
        >
          <div className="setupSectionHeading">
            <p className="setupEyebrow">OPTIONAL / ADD WHAT YOU HAVE</p>
            <h2 id="setup-optional-heading">More of your brand, in the same layout.</h2>
            <p>
              Only use genuine, approved material. These sections use the existing channel controls;
              leaving them empty adds no placeholder content to your public page.
            </p>
          </div>
          <div className="setupFilmGrid">
            <article>
              <h3>User Experiences</h3>
              <p>
                In Appearance → Public channel profile, select up to three approved customer videos
                under User Experiences. Confirm each contributor’s permission and save the profile
                draft for owner publication review.
              </p>
            </article>
            <article>
              <h3>News, launches and specials</h3>
              <p>
                In the same profile, choose Add update. Supply the type, title, text and HTTPS
                destination for up to three tiles. Save the draft for owner review; remove an update
                when it is no longer relevant.
              </p>
            </article>
            <article>
              <h3>Photographs and the full library</h3>
              <p>
                Published photographs sit below the video sections in equal preview frames. A
                preview may crop the image; its full-image link opens the original proportions in a
                new tab. The channel gallery omits its banner photograph and repeated assets. Full
                media library keeps the banner photograph accessible alongside other photographs and
                older public videos.
              </p>
            </article>
          </div>
          <p className="setupSectionNote">
            Watch Videos, About and Contact move to their sections on the channel. Shop Now opens
            your brand website. The four actions and page structure stay the same for every brand.
          </p>
        </section>

        <section className="setupSection setupShortForm" id="short-form">
          <div className="setupSectionHeading">
            <p className="setupEyebrow">PORTRAIT VIDEO / OPTIONAL</p>
            <h2>Made for the vertical screen.</h2>
            <p>
              Give short demonstrations, announcements and highlights their own section. Choose up
              to three approved short-form videos; older selections stay in your public library.
              Leave it unused and the section disappears.
            </p>
          </div>
          <div className="setupShortFormSpec">
            <div className="setupPortraitCanvas" aria-label="Portrait video canvas, 9 by 16">
              <span>9:16</span>
              <small>1080 × 1920 px</small>
            </div>
            <div>
              <h3>Your upload specification</h3>
              <ul>
                <li>
                  <b>Aspect ratio:</b> 9:16 portrait.
                </li>
                <li>
                  <b>Recommended size:</b> 1080 pixels wide × 1920 pixels high.
                </li>
                <li>
                  <b>Duration:</b> up to 3 minutes.
                </li>
                <li>
                  <b>File:</b> MP4 or MOV recommended.
                </li>
              </ul>
              <p>
                Keep important text and faces clear of the outer edges and player controls.
                Landscape films are never automatically cropped into this format.
              </p>
              <p>
                In Content, choose Short-form video under Upload format. After processing, open its
                library settings, choose Short-form video and save. Once approved, select Show in
                Short-form videos.
              </p>
              <p>
                Use a clear title and synopsis. Existing approved artwork is fitted inside the
                portrait card; it is not stretched or presented as a video frame.
              </p>
            </div>
          </div>
        </section>

        <section className="setupSection setupPublish" id="publish">
          <div className="setupSectionHeading">
            <p className="setupEyebrow">04 / THE FINAL REVIEW</p>
            <h2>Check it. Approve it. Go live.</h2>
            <p>
              A TNGO owner reviews your saved profile, required artwork and official-channel
              disclosure before publishing. Films and social links have their own approval steps.
            </p>
            <Link className="setupButton" href="/brand-studio">
              Continue in Brand Studio <span aria-hidden="true">↗</span>
            </Link>
          </div>
          <div className="setupReviewCard">
            <h3>Ready for review?</h3>
            <ul>
              <li>Brand details and enquiry destinations are correct.</li>
              <li>All three required artwork files are approved.</li>
              <li>Banner crops and logos work on mobile and desktop.</li>
              <li>Film titles, versions and rights are checked.</li>
              <li>Approved playback and contact links work.</li>
            </ul>
            <details>
              <summary>Screen sizes to check</summary>
              <p>
                Preview at 320 × 800, 390 × 844, 768 × 1024 and 1440 × 900 CSS pixels, plus 200%
                browser zoom. These are viewport checks; upload dimensions are listed above.
              </p>
            </details>
          </div>
        </section>
        <footer className="setupFooter">
          <p>One standard, across every brand.</p>
          <p>
            The layout, typography and navigation are fixed. There is no custom page, theme, CSS or
            layout option.
          </p>
          <Link href="/brands">Explore the brand channels ↗</Link>
        </footer>
      </main>
    </>
  );
}
