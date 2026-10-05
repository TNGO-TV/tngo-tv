# TNGO page shells

Branch tv/p0-968a594. Not deployed. Clerk not touched. No brands added. No video copied.

The shell is wired into the page routes:

- Brand: /brands/[slug] renders ChannelPageShell kind brand, then the existing manufacturer page.
- Creator: /creators/[slug] renders ChannelPageShell kind creator.
- Viewer: /viewers/[slug] renders ChannelPageShell kind viewer.

Required art from CHANNEL_ARTWORK_SPECS: logo_on_light 1800x600, channel_hero 2560x1440, channel_hero_mobile 1080x1920.
The verified mark is TNGO's own badge. It is not baked into the logo.
A viewer page cannot publish education.
Same layout for every brand. No new brand names.
