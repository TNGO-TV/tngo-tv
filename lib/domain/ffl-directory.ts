export type FflDealerRecord = {
  licenseNumber: string;
  licenseType: string;
  businessName: string;
  dbaName: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  latitude: number | null;
  longitude: number | null;
  fflOnFile: boolean;
  preferred: boolean;
  transferFeeMinor: number | null;
  active: boolean;
  updatedAt?: string;
};

/** Transfer-eligible ATF retail/dealer/manufacturer FFL types (excludes Type 03 C&R collectors). */
export const RETAIL_FFL_TYPES = new Set(["01", "02", "07", "08", "09"]);

/** Geographic centroids for all 50 US states (used for map focus & fallback pin placement). */
export const US_STATE_COORDS: Readonly<Record<string, { lat: number; lng: number }>> = {
  AL: { lat: 32.8067, lng: -86.7911 },
  AK: { lat: 61.3707, lng: -152.4044 },
  AZ: { lat: 33.7298, lng: -111.4312 },
  AR: { lat: 34.9697, lng: -92.3731 },
  CA: { lat: 36.1162, lng: -119.6816 },
  CO: { lat: 39.0598, lng: -105.3111 },
  CT: { lat: 41.5978, lng: -72.7554 },
  DE: { lat: 39.3185, lng: -75.5071 },
  FL: { lat: 27.7663, lng: -81.6868 },
  GA: { lat: 33.0406, lng: -83.6431 },
  HI: { lat: 21.0943, lng: -157.4983 },
  ID: { lat: 44.2405, lng: -114.4788 },
  IL: { lat: 40.3495, lng: -88.9861 },
  IN: { lat: 39.8494, lng: -86.2583 },
  IA: { lat: 42.0115, lng: -93.2105 },
  KS: { lat: 38.5266, lng: -96.7265 },
  KY: { lat: 37.6681, lng: -84.6701 },
  LA: { lat: 31.1695, lng: -91.8678 },
  ME: { lat: 44.6939, lng: -69.3819 },
  MD: { lat: 39.0639, lng: -76.8021 },
  MA: { lat: 42.2302, lng: -71.5301 },
  MI: { lat: 43.3266, lng: -84.5361 },
  MN: { lat: 45.6945, lng: -93.9002 },
  MS: { lat: 32.7416, lng: -89.6787 },
  MO: { lat: 38.4561, lng: -92.2884 },
  MT: { lat: 46.9219, lng: -110.4544 },
  NE: { lat: 41.1254, lng: -98.2681 },
  NV: { lat: 38.3135, lng: -117.0554 },
  NH: { lat: 43.4525, lng: -71.5639 },
  NJ: { lat: 40.2989, lng: -74.521 },
  NM: { lat: 34.8405, lng: -106.2485 },
  NY: { lat: 42.1657, lng: -74.9481 },
  NC: { lat: 35.6301, lng: -79.8064 },
  ND: { lat: 47.5289, lng: -99.784 },
  OH: { lat: 40.3888, lng: -82.7649 },
  OK: { lat: 35.5653, lng: -96.9289 },
  OR: { lat: 44.572, lng: -122.0709 },
  PA: { lat: 40.5908, lng: -77.2098 },
  RI: { lat: 41.6809, lng: -71.5118 },
  SC: { lat: 33.8569, lng: -80.945 },
  SD: { lat: 44.2998, lng: -99.4388 },
  TN: { lat: 35.7478, lng: -86.6923 },
  TX: { lat: 31.0545, lng: -97.5635 },
  UT: { lat: 40.15, lng: -111.8624 },
  VT: { lat: 44.0459, lng: -72.7107 },
  VA: { lat: 37.7693, lng: -78.17 },
  WA: { lat: 47.4009, lng: -121.4905 },
  WV: { lat: 38.4912, lng: -80.9545 },
  WI: { lat: 44.2685, lng: -89.6165 },
  WY: { lat: 42.7559, lng: -107.3025 },
};

const RAD = Math.PI / 180;
const MAP_SCALE = 1300;
const MAP_CENTER = { x: 487.5, y: 305 };

/** An equal-area conic projection between two parallels, centered on a point, in map pixels. */
function albers(
  south: number,
  north: number,
  meridian: number,
  center: readonly [number, number],
  scale: number,
  origin: { x: number; y: number },
) {
  const n = (Math.sin(south * RAD) + Math.sin(north * RAD)) / 2;
  const c = 1 + Math.sin(south * RAD) * (2 * n - Math.sin(south * RAD));
  const raw = (lng: number, lat: number) => {
    const r = Math.sqrt(c - 2 * n * Math.sin(lat * RAD)) / n;
    return { x: r * Math.sin(n * lng * RAD), y: Math.sqrt(c) / n - r * Math.cos(n * lng * RAD) };
  };
  const middle = raw(center[0], center[1]);
  return (lat: number, lng: number) => {
    // Alaska crosses the date line, so its longitude is measured from its own meridian.
    const point = raw(((lng - meridian + 540) % 360) - 180, lat);
    return {
      x: origin.x + scale * (point.x - middle.x),
      y: origin.y - scale * (point.y - middle.y),
    };
  };
}

const MAINLAND = albers(29.5, 45.5, -96, [-0.6, 38.7], MAP_SCALE, MAP_CENTER);
const ALASKA = albers(55, 65, -154, [-2, 58.5], MAP_SCALE * 0.35, {
  x: MAP_CENTER.x - 0.307 * MAP_SCALE,
  y: MAP_CENTER.y + 0.201 * MAP_SCALE,
});
const HAWAII = albers(8, 18, -157, [-3, 19.9], MAP_SCALE, {
  x: MAP_CENTER.x - 0.205 * MAP_SCALE,
  y: MAP_CENTER.y + 0.212 * MAP_SCALE,
});

/** Place a dealer on the 975 by 610 map drawn from US_STATE_SHAPES, with AK and HI inset. */
export function projectUsPoint(
  lat: number | null,
  lng: number | null,
  state: string,
  jitterSeed = "",
): { x: number; y: number } {
  const st = state.trim().toUpperCase();
  const exact = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const base = exact ? { lat, lng } : (US_STATE_COORDS[st] ?? { lat: 39.5, lng: -98.35 });
  const project = st === "AK" ? ALASKA : st === "HI" ? HAWAII : MAINLAND;
  let { x, y } = project(base.lat, base.lng);

  // Deterministic micro-spread when multiple dealers share only a state centroid
  if (!exact && jitterSeed) {
    let hash = 0;
    for (let i = 0; i < jitterSeed.length; i++) {
      hash = (hash * 31 + jitterSeed.charCodeAt(i)) | 0;
    }
    x += ((hash & 0xff) / 255 - 0.5) * 28;
    y += (((hash >> 8) & 0xff) / 255 - 0.5) * 20;
  }

  return {
    x: Math.round(Math.max(8, Math.min(967, x)) * 10) / 10,
    y: Math.round(Math.max(8, Math.min(602, y)) * 10) / 10,
  };
}

export function googleMapsDirectionsUrl(
  dealer: Pick<FflDealerRecord, "businessName" | "dbaName" | "street" | "city" | "state" | "zip">,
): string {
  const label = dealer.dbaName || dealer.businessName;
  const query = [label, dealer.street, dealer.city, dealer.state, dealer.zip]
    .filter(Boolean)
    .join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw.trim();
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses either:
 *  - Official ATF monthly FFL listing CSV or tab-delimited TXT (LIC_REGN..LIC_SEQN, LICENSE_NAME, BUSINESS_NAME, PREMISE_*)
 *  - Simplified dealer CSV (license_number, business_name, dba_name, street, city, state, zip, phone, latitude, longitude, ffl_on_file, preferred)
 */
export function parseAtfFflText(text: string): {
  dealers: FflDealerRecord[];
  skippedNonRetail: number;
  skippedInvalid: number;
} {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return { dealers: [], skippedNonRetail: 0, skippedInvalid: 0 };
  }

  const headerLine = lines[0];
  const delimiter = headerLine.includes("\t") ? "\t" : ",";
  const headers = splitDelimitedLine(headerLine, delimiter).map((h) =>
    h.toUpperCase().replace(/[^A-Z0-9_]/g, ""),
  );
  const col = (name: string) => headers.indexOf(name);

  // Official ATF format indices
  const idxRegn = col("LIC_REGN");
  const idxDist = col("LIC_DIST");
  const idxCnty = col("LIC_CNTY");
  const idxType = col("LIC_TYPE");
  const idxXprdte = col("LIC_XPRDTE");
  const idxSeqn = col("LIC_SEQN");
  const idxLicName = col("LICENSE_NAME");
  const idxBusName = col("BUSINESS_NAME");
  const idxStreet = col("PREMISE_STREET");
  const idxCity = col("PREMISE_CITY");
  const idxState = col("PREMISE_STATE");
  const idxZip = col("PREMISE_ZIP_CODE");
  const idxPhone = col("VOICE_PHONE");

  // Simplified CSV indices
  const idxSimpleLic = col("LICENSE_NUMBER");
  const idxSimpleType = col("LICENSE_TYPE");
  const idxSimpleDba = col("DBA_NAME");
  const idxSimpleStreet = col("STREET");
  const idxSimpleCity = col("CITY");
  const idxSimpleState = col("STATE");
  const idxSimpleZip = col("ZIP");
  const idxSimplePhone = col("PHONE");
  const idxLat = col("LATITUDE");
  const idxLng = col("LONGITUDE");
  const idxOnFile = col("FFL_ON_FILE");
  const idxPreferred = col("PREFERRED");

  const isAtfFormat = idxRegn >= 0 && idxDist >= 0 && idxSeqn >= 0;
  const dealers: FflDealerRecord[] = [];
  let skippedNonRetail = 0;
  let skippedInvalid = 0;

  for (let i = 1; i < lines.length; i++) {
    const row = splitDelimitedLine(lines[i], delimiter);
    const get = (idx: number) => (idx >= 0 && idx < row.length ? row[idx].trim() : "");

    let licenseNumber = "";
    let licenseType = "01";
    let businessName = "";
    let dbaName = "";
    let street = "";
    let city = "";
    let state = "";
    let zip = "";
    let phone = "";

    if (isAtfFormat) {
      licenseType = get(idxType).padStart(2, "0");
      if (!RETAIL_FFL_TYPES.has(licenseType)) {
        skippedNonRetail++;
        continue;
      }
      const regn = get(idxRegn);
      const dist = get(idxDist);
      const cnty = get(idxCnty);
      const xpr = get(idxXprdte);
      const seqn = get(idxSeqn);
      if (!regn || !dist || !seqn) {
        skippedInvalid++;
        continue;
      }
      licenseNumber = `${regn}-${dist}-${cnty}-${licenseType}-${xpr}-${seqn}`;
      businessName = get(idxLicName) || get(idxBusName);
      dbaName = get(idxBusName);
      street = get(idxStreet);
      city = get(idxCity);
      state = get(idxState).toUpperCase().slice(0, 2);
      zip = get(idxZip).replace(/\D/g, "").slice(0, 5);
      phone = formatPhone(get(idxPhone));
    } else {
      licenseNumber = get(idxSimpleLic);
      licenseType = (get(idxSimpleType) || "01").padStart(2, "0");
      if (licenseType && !RETAIL_FFL_TYPES.has(licenseType)) {
        skippedNonRetail++;
        continue;
      }
      businessName = get(idxBusName) || get(idxLicName);
      dbaName = get(idxSimpleDba);
      street = get(idxSimpleStreet) || get(idxStreet);
      city = get(idxSimpleCity) || get(idxCity);
      state = (get(idxSimpleState) || get(idxState)).toUpperCase().slice(0, 2);
      zip = (get(idxSimpleZip) || get(idxZip)).replace(/\D/g, "").slice(0, 5);
      phone = formatPhone(get(idxSimplePhone) || get(idxPhone));
    }

    if (!licenseNumber || !businessName || !state || zip.length < 5) {
      skippedInvalid++;
      continue;
    }

    const latNum = Number(get(idxLat));
    const lngNum = Number(get(idxLng));
    const latitude = get(idxLat) !== "" && Number.isFinite(latNum) ? latNum : null;
    const longitude = get(idxLng) !== "" && Number.isFinite(lngNum) ? lngNum : null;
    const fflOnFile = /^(1|true|yes)$/i.test(get(idxOnFile));
    const preferred = /^(1|true|yes)$/i.test(get(idxPreferred));

    dealers.push({
      licenseNumber: licenseNumber.slice(0, 32),
      licenseType,
      businessName: businessName.slice(0, 140),
      dbaName: dbaName.slice(0, 140),
      street: street.slice(0, 160),
      city: city.slice(0, 80),
      state,
      zip,
      phone: phone.slice(0, 32),
      latitude,
      longitude,
      fflOnFile,
      preferred,
      transferFeeMinor: null,
      active: true,
    });
  }

  return { dealers, skippedNonRetail, skippedInvalid };
}
