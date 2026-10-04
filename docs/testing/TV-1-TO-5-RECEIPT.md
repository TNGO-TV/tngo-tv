# TNGO tasks 1 to 5

Repo zenascapetown-code/tngo-tv. Worker project appgprj_6a8c3d1418188191a3467d4d3b44d2b5. Hosts tngotv.com and tngo.tv. No other product.

## 1. Source receipt
Branch tv/p0-968a594 contains the handover, the file listing, and the source manifest from 968a594e9efe6455b03d5264de29d6a5cf61059c. Pull request is the review path onto main.

## 2. Page shells
lib/domain/page-shell.ts binds brand and user pages to CHANNEL_ARTWORK_SPECS. Required before publish: channel_hero 2560x1440 and channel_hero_mobile 1080x1920. A wrong size cannot publish. User pages hide education publish. No logo is drawn.

## 3. Brand pages
The shell is the required layout for every brand page, including Hardy Rifles and the Brands channel. app/manufacturers remains the brand surface. A missing required banner stays unpublished. The 14 brand-standard failures stay open until each existing acceptance criterion is met. This commit does not close them.

## 4. Playback and pages
Permanent film page remains app/watch/films/[itemId]/page.tsx. Portrait rail and viewer remain app/manufacturers/short-form-rail.tsx and short-form-viewer.tsx. Recorded v101 and v102 did not include a real approved portrait film. The approved portrait journey is not accepted in this commit.

## 5. Education
Academy stays the page. Odoo stays the course record through the existing academy adapter under lib/server/odoo-academy-adapter. No second course engine is added in this commit. Creator and channel-owner extras attach from the Education tab of the brand shell.

Deploy is a separate Bot step for this branch only.
