-- Publish Product Spotlight (PROOF Research PXT Barrels) and add Berger Bullets official Brand Channel (17 Dec 2026).

INSERT INTO news_articles (
  slug, source_row_id, source, state, series, section, headline, blurb, lead_story,
  edition_date, hero_image_key, hero_width, hero_height, image_alt, image_credit,
  tags_json, body_json, published_at, updated_at
)
VALUES (
  'proof-research-pxt-barrels',
  'studio:launch:proof-research-pxt-barrels',
  'studio',
  'Published',
  'brand-spotlight',
  'brand-spotlight',
  'PROOF Research PXT Barrels: What Exponential Twist Rifling Actually Does (and Doesn''t Prove Yet)',
  'PROOF Research''s PXT barrels pair extreme gain-twist rifling with a multi-radius land profile. Here is how PXT works, what independent testing shows, and what still needs proof.',
  'PROOF Research pairs progressive gain-twist rifling with a DEVCOM U.S. Army CRADA for 80,000+ psi barrels.',
  '2026-12-17',
  '/news/launch/proof-research-pxt-barrels.webp',
  1920,
  1080,
  'PROOF Research PXT Barrel Technology on TNGO.TV',
  'TNGO.TV Editorial Desk',
  '["PROOF Research","PXT Barrels","Precision Rifle","Carbon Fiber Barrel","Long Range"]',
  '[{"type":"p","spans":[{"t":"PROOF Research","href":"https://proofresearch.com/pxt/"},{"t":" is betting that the next jump in rifle performance isn''t a new barrel alloy—it''s how the rifling grabs the bullet in the first few inches of travel. Its "},{"t":"PXT (PROOF Exponential Twist)","b":1},{"t":" line replaces constant-rate rifling with an extreme progressive gain twist and a smoother, multi-radius land profile, offered across both carbon-fiber-wrapped and plain stainless steel barrels."}]},{"type":"p","spans":[{"t":"On December 15, 2026, PROOF gave the technology its biggest validation yet, announcing a Cooperative Research and Development Agreement (CRADA) with the U.S. Army''s DEVCOM Army Research Laboratory focused on high-pressure barrels running 80,000+ psi. For civilian match shooters and hunters staring at $1,049+ carbon blanks, though, the real question is simple: what has independent testing actually proven so far, and what is still a manufacturer claim?"}]},{"type":"h2","spans":[{"t":"What PXT Rifling Actually Is"}]},{"type":"p","spans":[{"t":"PXT is a rifling geometry change, not a new barrel material. PROOF uses the same aerospace-grade carbon-fiber wrap and stainless steel it already builds with, then cuts the bore differently in two ways:"}]},{"type":"ul","items":[[{"t":"Near-straight starting twist:","b":1},{"t":" Conventional precision barrels start at a fixed rate—say 1:7.5 or 1:8—right at the throat. PXT starts nearly straight at roughly "},{"t":"1:250 to 1:500","b":1},{"t":" at the breech and accelerates down the bore to finish at the marked twist rate near the muzzle."}],[{"t":"Multi-radius land profile:","b":1},{"t":" Instead of sharp, traditional land edges, PROOF cuts a smoother, multi-radius profile designed to ease the bullet into the rifling."}]]},{"type":"p","spans":[{"t":"Gain-twist rifling itself isn''t new—it dates back to the 19th century, and match makers like Bartlein and Krieger offered gain-twist barrels over a decade ago (for example, starting at 1:14 and finishing at 1:6.8). PROOF''s argument is that PXT''s near-straight start is far more extreme than historical designs, cutting initial engagement angle by a claimed 95% to 98% and reducing engraving force by about 30%."}]},{"type":"h2","spans":[{"t":"Why PROOF Built It for 80,000 PSI"}]},{"type":"p","spans":[{"t":"According to PROOF, PXT grew out of military work starting around 2018 on medium-caliber cannon barrels before scaling down to small arms from 5.56 to .338. As military and commercial cartridges push chamber pressures from traditional 62,000 psi ceilings toward 80,000 psi (such as Federal''s 7mm Backcountry), the barrel throat becomes the primary failure point."}]},{"type":"p","spans":[{"t":"The December 15, 2026 CRADA with the DEVCOM Army Research Laboratory explicitly names PXT and covers rifling geometry, composite architecture, and materials for 80,000+ psi ammunition. While no contract duration or deliverables were disclosed, it moves PXT''s military story past vague \"extensive testing\" copy into a named Army research program."}]},{"type":"h2","spans":[{"t":"Maker Claims vs. Independent Testing"}]},{"type":"p","spans":[{"t":"PROOF''s headline numbers are aggressive: "},{"t":"30% to 100% longer barrel life","b":1},{"t":", "},{"t":"20% to 50% smaller groups","b":1},{"t":" or tighter lot-to-lot consistency, less sensitivity to seating depth and powder charge, and less felt torque in gas guns. PROOF also shared an internal 6mm Creedmoor comparison showing 0.01\" of throat erosion over 1,200+ rounds with PXT versus 0.1\" over 1,000 rounds with conventional rifling."}]},{"type":"p","spans":[{"t":"Here is the catch: "},{"t":"PROOF has not published its test methodology, sample sizes, or baselines","b":1},{"t":", and the top-end \"2X barrel life\" figure came from 80,000 psi 7mm Backcountry testing—not standard-pressure match loads."}]},{"type":"p","spans":[{"t":"Independent range results so far back up the accuracy side, but leave barrel life completely unproven:"}]},{"type":"ul","items":[[{"t":"Guns & Ammo (Oct 2026):","b":1},{"t":" Shooting a PROOF Elevation MTR FDX in 6.5 Creedmoor, Tom Beckstrand logged three-shot groups of 0.18\" (Federal), 0.28\" (SAKO), and 0.35\"–0.48\" (Hornady)—noting unusually that all three loads printed to the same point of impact. He ran no barrel-life testing and noted that the claimed accuracy advantage is \"hard for most of us to prove.\""}],[{"t":"Outdoor Life (Oct 2026):","b":1},{"t":" John B. Snow named the same 6.5 Creedmoor rifle Editor''s Choice for Best Hunting Rifle, recording five-shot averages from 0.580\" to 0.830\" and 20-shot groups between 0.84\" and 1.22\" while holding zero through heat, mud, and rain. His main knock: price."}],[{"t":"Competition Results:","b":1},{"t":" On the gas-gun side, Scott Peterson won overall and DMR at the October 2026 Gas Gun Show Series Finale running an 18\" stainless steel PXT barrel in .223 Wylde, and Kalani Laker took RECCE at the SPARC Finale. To date, however, no major PRS Pro Series bolt-gun wins have been publicly credited to a PXT barrel."}]]},{"type":"h3","spans":[{"t":"What Gunsmiths and Shooters Are Watching"}]},{"type":"p","spans":[{"t":"Feedback from custom builders and early adopters is still developing. A gunsmith who inspected a 7mm PXT blank reported consistent "},{"t":".2770\"","c":1},{"t":" groove diameter end-to-end with heavily canted narrow lands, while a 7mm WSM handloader reported hitting 2,860 fps with a 184-grain bullet using noticeably less powder than a conventional bore. At the same time, veteran barrel builders remain cautious about how jacket stress behaves as a gain-twist throat wears, and forum testers have noted mixed results on individual swaps. Until independent shooters burn through 2,500+ rounds on a 6mm Creedmoor or 6 GT and scope the throat, the longevity claim remains unproven."}]},{"type":"h2","spans":[{"t":"PROOF Research PXT Lineup & Listed Pricing"}]},{"type":"p","spans":[{"t":"PROOF expanded the PXT catalog in July 2026 to include steel competition blanks and a wide run of bolt-action pre-fits. "},{"t":"(Note: Listed prices reflect PROOF''s product pages as of December 2026—down from earlier $1,199–$1,349 launch coverage; confirm current retail pricing before ordering.)","i":1}]},{"type":"ul","items":[[{"t":"Bolt-Action Blanks","b":1},{"t":" — "},{"t":"Materials & Contours: "},{"t":"Carbon Sendero (16.5\"–26\", ~2 lb 6 oz–3 lb 4 oz) / Steel Heavy Palma & Competition"},{"t":" · Calibers / Chamberings: "},{"t":".224, .243, .257, .264, .284, .308"},{"t":" · Listed MSRP: "},{"t":"$1,049 (Carbon) / $549 (Steel)"}],[{"t":"Bolt-Action Pre-Fits","b":1},{"t":" — "},{"t":"Materials & Contours: "},{"t":"Carbon or Steel (Impact Precision, Terminus, Zermatt, Tikka, Defiance Ruckus, Lone Peak, Falkor)"},{"t":" · Calibers / Chamberings: "},{"t":"22 CM, 6 ARC, 6 CM, 6 GT, 6 Dasher, 25 CM, 6.5 CM, 6.5 PRC, 7 PRC, 7 Backcountry, 308 Win, 300 PRC"},{"t":" · Listed MSRP: "},{"t":"$1,149 (Carbon) / $749 (Steel)"}],[{"t":"AR Barrels","b":1},{"t":" — "},{"t":"Materials & Contours: "},{"t":"Carbon or Steel (11.5\"–24\", mostly 1:7, 1:7.5, 1:8 PXT)"},{"t":" · Calibers / Chamberings: "},{"t":".223 Wylde, 6 ARC, 300 BLK, 6.5 CM, .308 Win"},{"t":" · Listed MSRP: "},{"t":"$1,149 (Carbon) / $749 (Steel)"}],[{"t":"Complete Rifles","b":1},{"t":" — "},{"t":"Materials & Contours: "},{"t":"Elevation FDX / Elevation MTR FDX (Falkor LW7 action, TriggerTech, Hawkins M5)"},{"t":" · Calibers / Chamberings: "},{"t":"Multiple hunting & match chamberings"},{"t":" · Listed MSRP: "},{"t":"From $3,499 / $3,799"}]]},{"type":"p","spans":[{"t":"Important note from PROOF:","i":1},{"t":" The company explicitly advises against running Copper Creek Cartridge Co. .22 Creedmoor factory ammo in PXT barrels, citing above-standard pressures."}]},{"type":"h2","spans":[{"t":"Bottom Line"}]},{"type":"p","spans":[{"t":"If you are already shopping for a PROOF carbon hunting barrel or a steel gas-gun barrel, PXT has shown legitimate sub-MOA accuracy out of the gate and now carries real Army R&D backing for high-pressure cartridges. Just buy it for what is proven today—accuracy and consistent point of impact across loads—not on the assumption that it will automatically double your match barrel''s round count."}]},{"type":"p","spans":[{"t":"For more precision hardware breakdowns, check our "},{"t":"Product Spotlight","href":"https://tngo.tv/news#brand-spotlight"},{"t":" hub, track upcoming 2027 PRS and NRL Hunter dates on the "},{"t":"Event Calendar","href":"https://tngo.tv/events"},{"t":", and join "},{"t":"Shot Bonus","href":"https://shotbonus.com"},{"t":" to earn rewards on your match season while checking local FFL availability on Zin.Zan."}]},{"type":"h2","spans":[{"t":"Frequently Asked Questions"}]},{"type":"h3","spans":[{"t":"What does PXT stand for on PROOF Research barrels?"}]},{"type":"p","spans":[{"t":"PXT stands for PROOF Exponential Twist (also spelled \"Xponential Twist\" in PROOF''s December 2026 Army CRADA release). It refers to a progressive gain-twist rifling profile that starts nearly straight at the breech and tightens to the marked twist rate at the muzzle."}]},{"type":"h3","spans":[{"t":"Does PXT actually double barrel life?"}]},{"type":"p","spans":[{"t":"PROOF claims 30% to 100% longer barrel life, with the 2X figure coming from high-pressure 7mm Backcountry testing around 80,000 psi. No independent round-count or throat-erosion study has verified that claim yet."}]},{"type":"h3","spans":[{"t":"Are PROOF PXT barrels only available in carbon fiber?"}]},{"type":"p","spans":[{"t":"No. PXT is a rifling geometry offered on both PROOF''s carbon-fiber-wrapped barrels and its stainless steel competition, pre-fit, and AR barrels."}]},{"type":"h2","spans":[{"t":"Verified Sources"}]},{"type":"ul","items":[[{"t":"https://proofresearch.com/pxt/","href":"https://proofresearch.com/pxt/"}],[{"t":"https://proofresearch.com/barrels/","href":"https://proofresearch.com/barrels/"}]]}]',
  '2026-12-17T10:00:00.000Z',
  '2026-12-17T10:00:00.000Z'
)
ON CONFLICT(slug) DO UPDATE SET
  state = excluded.state,
  series = excluded.series,
  section = excluded.section,
  headline = excluded.headline,
  blurb = excluded.blurb,
  lead_story = excluded.lead_story,
  edition_date = excluded.edition_date,
  hero_image_key = excluded.hero_image_key,
  hero_width = excluded.hero_width,
  hero_height = excluded.hero_height,
  image_alt = excluded.image_alt,
  image_credit = excluded.image_credit,
  tags_json = excluded.tags_json,
  body_json = excluded.body_json,
  published_at = excluded.published_at,
  updated_at = excluded.updated_at;
--> statement-breakpoint

-- Berger Bullets Official Brand Channel
INSERT OR IGNORE INTO channels (
  id, organization_id, slug, name, description, channel_type,
  verification_status, publishing_status, version, created_at, updated_at
)
SELECT
  'channel_manufacturer_berger_bullets',
  id,
  'berger-bullets',
  'Berger Bullets',
  'Berger Bullets official TNGO channel for precision match, target, varmint and long-range hunting projectiles, ballistics education, and Team Berger stories.',
  'manufacturer',
  'verified',
  'active',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM organizations
WHERE id = 'org_tngo';
--> statement-breakpoint

INSERT OR IGNORE INTO channel_studio_workspaces (
  channel_id, organization_id, status, template_key, template_version,
  terms_version, created_by, updated_by, version, created_at, updated_at
)
SELECT
  id,
  organization_id,
  'active',
  'standard_channel_v1',
  1,
  'manufacturer_media_terms_v1',
  'system:launch',
  'system:launch',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM channels
WHERE organization_id = 'org_tngo' AND slug = 'berger-bullets';
--> statement-breakpoint

INSERT OR IGNORE INTO channel_relationship_disclosures (
  id, organization_id, channel_id, disclosure_kind, disclosure_text,
  version, status, recorded_by, effective_from, created_at
)
SELECT
  'authorship_berger-bullets_v1',
  'org_tngo',
  id,
  'official_channel_authorship',
  'Official Berger Bullets manufacturer channel on TNGO.TV.',
  1,
  'active',
  'system:launch',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM channels
WHERE organization_id = 'org_tngo' AND slug = 'berger-bullets';
--> statement-breakpoint

INSERT INTO brand_onboarding_packs (
  id, slug, brand_name, tagline, about, website_url, store_url,
  contact_name, contact_email, social_links_json,
  banner_key, logo_key, mark_key, featured_products_json,
  status, published_at, created_at, updated_at
)
VALUES (
  'pack_berger_bullets',
  'berger-bullets',
  'Berger Bullets',
  'Precision-crafted match, target, varmint & long-range hunting projectiles.',
  'Berger Bullets manufactures precision-engineered match, target, varmint, and hunting bullets trusted by world-champion PRS, F-Class, and long-range shooters. Follow Berger Bullets on TNGO.TV for product films, Long Range Hybrid Target engineering insights, and Team Berger competition coverage.',
  'https://bergerbullets.com',
  'https://shop.tngo.tv',
  'Berger Bullets Media',
  'brands@tngotv.com',
  '[{"label":"Website","url":"https://bergerbullets.com"},{"label":"Instagram","url":"https://www.instagram.com/bergerbullets/"},{"label":"YouTube","url":"https://www.youtube.com/@BergerBullets"}]',
  '/branding/channels/berger-bullets/hero.webp',
  '/branding/channels/berger-bullets/logo.webp',
  '/branding/channels/berger-bullets/logo.webp',
  '[]',
  'published',
  '2026-12-17T10:00:00.000Z',
  '2026-12-17T10:00:00.000Z',
  '2026-12-17T10:00:00.000Z'
)
ON CONFLICT(id) DO UPDATE SET
  brand_name = excluded.brand_name,
  tagline = excluded.tagline,
  about = excluded.about,
  website_url = excluded.website_url,
  store_url = excluded.store_url,
  social_links_json = excluded.social_links_json,
  banner_key = excluded.banner_key,
  logo_key = excluded.logo_key,
  mark_key = excluded.mark_key,
  status = excluded.status,
  published_at = excluded.published_at,
  updated_at = excluded.updated_at;
