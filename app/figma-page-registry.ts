export type PageFrameReference = { route: string; mode: string; nodes: Record<390 | 1440 | 1920, string> };

export const pageFrames: PageFrameReference[] = [
  {
    "route": "/activate",
    "mode": "Light",
    "nodes": {
      "390": "355:160",
      "1440": "355:219",
      "1920": "355:263"
    }
  },
  {
    "route": "/brand-access",
    "mode": "Light",
    "nodes": {
      "390": "356:258",
      "1440": "356:319",
      "1920": "356:365"
    }
  },
  {
    "route": "/channel-access",
    "mode": "Light",
    "nodes": {
      "390": "356:412",
      "1440": "356:473",
      "1920": "356:519"
    }
  },
  {
    "route": "/brand-channel-guide",
    "mode": "Light",
    "nodes": {
      "390": "356:566",
      "1440": "356:641",
      "1920": "356:715"
    }
  },
  {
    "route": "/brands/[slug]/library",
    "mode": "Dark",
    "nodes": {
      "390": "356:790",
      "1440": "356:871",
      "1920": "356:979"
    }
  },
  {
    "route": "/creators/onboarding",
    "mode": "Light",
    "nodes": {
      "390": "356:1088",
      "1440": "356:1169",
      "1920": "356:1235"
    }
  },
  {
    "route": "/enquire",
    "mode": "Light",
    "nodes": {
      "390": "356:1302",
      "1440": "356:1373",
      "1920": "356:1429"
    }
  },
  {
    "route": "/install",
    "mode": "Light",
    "nodes": {
      "390": "356:1486",
      "1440": "356:1551",
      "1920": "356:1601"
    }
  },
  {
    "route": "/instructors/[slug]",
    "mode": "Light",
    "nodes": {
      "390": "356:1652",
      "1440": "356:1736",
      "1920": "356:1859"
    }
  },
  {
    "route": "/invite",
    "mode": "Light",
    "nodes": {
      "390": "356:1983",
      "1440": "356:2045",
      "1920": "356:2092"
    }
  },
  {
    "route": "/invite/accept",
    "mode": "Light",
    "nodes": {
      "390": "360:1529",
      "1440": "360:1594",
      "1920": "360:1644"
    }
  },
  {
    "route": "/legal/[policy]",
    "mode": "Light",
    "nodes": {
      "390": "360:1695",
      "1440": "360:1754",
      "1920": "360:1798"
    }
  },
  {
    "route": "/news/[slug]",
    "mode": "Light",
    "nodes": {
      "390": "360:1843",
      "1440": "360:1915",
      "1920": "360:2000"
    }
  },
  {
    "route": "/social/[[...path]]",
    "mode": "Dark",
    "nodes": {
      "390": "360:2086",
      "1440": "360:2167",
      "1920": "360:2261"
    }
  },
  {
    "route": "/tv",
    "mode": "Dark",
    "nodes": {
      "390": "360:2356",
      "1440": "360:2427",
      "1920": "360:2497"
    }
  },
  {
    "route": "/viewers/[slug]",
    "mode": "Light",
    "nodes": {
      "390": "360:2568",
      "1440": "360:2624",
      "1920": "360:2665"
    }
  },
  {
    "route": "/watch/films/[itemId]",
    "mode": "Dark",
    "nodes": {
      "390": "360:2707",
      "1440": "82:13581",
      "1920": "82:13791"
    }
  },
  {
    "route": "/watch/short-form",
    "mode": "Dark",
    "nodes": {
      "390": "360:2782",
      "1440": "360:2851",
      "1920": "360:2919"
    }
  },
  {
    "route": "/academy",
    "mode": "Light",
    "nodes": {
      "390": "360:2988",
      "1440": "360:3104",
      "1920": "360:3313"
    }
  },
  {
    "route": "/academy/certificates/[certificateId]",
    "mode": "Light",
    "nodes": {
      "390": "360:3523",
      "1440": "360:3577",
      "1920": "360:3616"
    }
  }
];

/** Match whole route segments so a parent does not restyle approved child pages. */
export function pageFrameForPath(pathname: string | null): PageFrameReference | undefined {
  if (!pathname) return undefined;
  const path = pathname.replace(/\/+$/, "") || "/";
  const segments = path.split("/").filter(Boolean);
  return pageFrames.find(frame => {
    const pattern = frame.route.split("/").filter(Boolean);
    const catchAll = pattern.findIndex(segment => segment.startsWith("[[..."));
    if (catchAll < 0 && pattern.length !== segments.length) return false;
    return pattern.every((segment, index) => segment.startsWith("[[...") ||
      Boolean(segments[index]) && (segment.startsWith("[") || segment === segments[index]));
  });
}
