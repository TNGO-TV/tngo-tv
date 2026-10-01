import Link from "next/link";
import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { CHANNEL_ARTWORK_SPECS, channelArtworkTemplatePath } from "../../lib/domain/channel-studio";
import "./setup-guide.css";

export const metadata: Metadata = { title: "Brand channel setup guide | TNGO TV", description: "The standard TNGO brand channel: setup, artwork dimensions, content and launch checklist." };

export default function BrandChannelGuide() {
  return <><SiteHeader /><main className="brandSetupGuide">
    <header><p>TNGO · BRAND CHANNELS</p><h1>Set up your brand channel</h1>
      <p>Every brand uses the same channel layout, player and publishing workflow. Supply your identity and approved content; TNGO provides the structure.</p>
      <a href="/brand-studio">Open Brand Studio</a> <Link href="/manufacturers">View brand channels</Link>
    </header>
    <section><h2>One channel structure</h2>
      <ol><li>Brand banner, logo, name and official-channel disclosure.</li><li>Films and photographs, with search and collections.</li><li>Official social links.</li><li>Contact form with approved enquiry destinations.</li><li>About the channel, editorial separation and any material relationship.</li></ol>
      <p>The order, typography, colours, navigation and player are fixed. There is no custom page, theme, CSS or layout option.</p>
    </section>
    <section><h2>From invitation to launch</h2><ol className="brandSetupSteps">
      <li><h3>Accept your invitation</h3><p>Sign in with the invited account and open your assigned channel in Brand Studio. Ask the TNGO team to provision access if no channel is listed.</p></li>
      <li><h3>Confirm your identity</h3><p>Provide the legal brand name, public name, official website, a short factual description and the person authorised to manage the channel. TNGO verifies the brand before its channel goes public.</p></li>
      <li><h3>Prepare your artwork</h3><p>Use the exact pixel sizes below. Keep the important subject inside the centred safe area. Upload genuine brand assets in Studio’s appearance section with meaningful alternative text.</p></li>
      <li><h3>Organise your films</h3><p>Supply a clear title, a factual synopsis, collection and thumbnail for each film. Identify shorter edits, alternate exports and language versions of the same film together. Keep separate episodes separate. Preserve the real image/video and portrait/landscape labels.</p></li>
      <li><h3>Confirm rights and contacts</h3><p>Confirm permission for the footage, music and artwork. Save the description, official HTTPS contact page and enquiry destinations in Brand Studio’s Public channel profile. Add official social profiles separately. Imported and uploaded content stays private until reviewed.</p></li>
      <li><h3>Review the complete channel</h3><p>Check the banner crop, logo, spelling, video versions, playback, links and enquiry routing at the preview sizes below. Uploading or completing an encode does not publish content.</p></li>
      <li><h3>Request publication</h3><p>An owner reviews the saved profile, approves the required artwork and records the official-channel disclosure before choosing Publish channel profile in Brand Studio. The channel then uses the standard public layout without a new page build. Films and social links retain their separate approval steps; accepting an invitation does not publish them.</p></li>
    </ol></section>
    <section><h2>Artwork specifications</h2><p>All dimensions are width × height in pixels. Size limits are MiB. Template links show the canvas and safe area; use them as guides, not as finished artwork.</p>
      <div className="brandSetupTable"><table><thead><tr><th>Asset</th><th>Canvas</th><th>Centred safe area</th><th>Format / limit</th><th>Required</th></tr></thead>
        <tbody>{CHANNEL_ARTWORK_SPECS.map(spec => <tr key={spec.slot}><th scope="row"><a href={channelArtworkTemplatePath(spec.slot)}>{spec.title}</a><small>{spec.description}</small></th><td>{spec.width} × {spec.height}</td><td>{spec.safeWidth} × {spec.safeHeight}</td><td>{spec.formatLabel}<br />{spec.maxBytes / (1024 * 1024)} MiB</td><td>{spec.required ? "Yes" : "When used"}</td></tr>)}</tbody></table></div>
      <p>Keep text, watermarks, verification badges and play buttons out of banners and thumbnails. TNGO adds its own interface. Supply mobile artwork separately; never stretch a landscape image into a portrait.</p>
    </section>
    <section><h2>Screen and preview sizes</h2><p>A screen has no single fixed size. The standard channel responds to the viewer’s viewport; the asset dimensions above are fixed upload requirements.</p>
      <ul><li>Small phone: 320 × 800 CSS pixels.</li><li>Phone: 390 × 844 CSS pixels.</li><li>Tablet: 768 × 1024 CSS pixels.</li><li>Desktop: 1440 × 900 CSS pixels.</li></ul>
      <p>Check each size and 200% browser zoom. The name, primary actions and contact controls must remain readable and operable. Preview the actual crop before publication; a safe area is not a promise that every pixel appears on every screen.</p>
    </section>
    <section><h2>Launch checklist</h2><ul><li>Verified brand and authorised channel administrators.</li><li>Required artwork uploaded, reviewed and legible.</li><li>One organised catalogue with explicit film versions.</li><li>Approved playback works; private drafts remain private.</li><li>Correct official profiles, contact destinations and disclosures.</li><li>Mobile and desktop review completed.</li><li>Publication confirmed by TNGO.</li></ul></section>
  </main></>;
}
