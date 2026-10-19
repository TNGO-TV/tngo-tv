# Academy correction — 19 October 2026

## Owner direction

Academy is the learning platform, never a channel. The five channels, in order:

1. Firearms 101 (`firearms-101`)
2. Skills and Training (`skills-and-training`)
3. Gunsmith (`gunsmith`)
4. Sport Shooting (`sport-shooting`)
5. Advanced Skills (`advanced-skills`)

Courses belong to channels; each course has a page containing its lessons.
The owner's latest amendment permits placeholders at the exact brief dimensions.
No invented artwork or cropping. Phone tiles are full width with sideways swipe.
Prepare Academy home and five channel screenshots at phone and desktop sizes,
then wait for owner approval. Do not open further chats or release to production.

## Course assignments awaiting the owner

Read-only public inventory checked on the Odoo test copy and tngotv.com:

| Course | Current channel | Destination |
| --- | --- | --- |
| TNGO Test — Range Day | Range Day | Awaiting owner |
| TNGO Test — Competition Shooting | Competition Shooting | Awaiting owner |
| TNGO Test — Skills | Skills | Awaiting owner |

TNGO Test — Firearms 101 and TNGO Test — Gunsmith already use retained channels.
This inventory covers publicly listed courses only. Private/archived records and
D1 associations still require an authenticated audit before any data migration.
No course assignments, Odoo tags or hosted data have been changed.

## Design evidence and pending inputs

The supplied Claude artifact returns “Page not found” in a browser.
The new Figma file currently lists only 00 Foundations. The old file contains
Academy home v2 phone (72:1576), laptop (72:1528), channel phone (87:60), and
channel laptop (87:105) frames, with obsolete channel names.
The exact approved Academy brief/dimensions and design approval are unresolved.
Do not claim that these old frames are approved for the corrected structure.

## Working source

Base: c4fec34 on claude/integrate-lanes-20261009.
Working branch: grok/academy-command-centre.

Canonical channel definitions, routes, sitemap, course studio selectors,
Odoo configuration and unknown-tag fallback have been updated locally.
Unknown Odoo tags are left unassigned rather than mapped to Academy.
A new, unapplied migration validates new courses against the five channels
without requiring an Academy parent channel. All 21 Academy test files pass.
Existing database migrations are historical; retirement of stored legacy channel
records and their dependencies must follow the inventory and owner assignments.
The current mobile source has no Academy channel UI or removed channel names.
Its Academy experience has not been implemented or visually verified.

Not deployed, merged or approved. No final review screenshots yet.
