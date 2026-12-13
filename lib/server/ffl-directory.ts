import { getD1 } from "../../db";
import type { FflDealerRecord } from "../domain/ffl-directory";

type FflRow = {
  license_number: string;
  license_type: string;
  business_name: string;
  dba_name: string;
  street: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  latitude: number | null;
  longitude: number | null;
  ffl_on_file: number;
  preferred: number;
  transfer_fee_minor: number | null;
  active: number;
  updated_at: string;
};

function mapRow(row: FflRow): FflDealerRecord {
  return {
    licenseNumber: row.license_number,
    licenseType: row.license_type,
    businessName: row.business_name,
    dbaName: row.dba_name,
    street: row.street,
    city: row.city,
    state: row.state,
    zip: row.zip,
    phone: row.phone,
    latitude: row.latitude,
    longitude: row.longitude,
    fflOnFile: row.ffl_on_file === 1,
    preferred: row.preferred === 1,
    transferFeeMinor: row.transfer_fee_minor,
    active: row.active === 1,
    updatedAt: row.updated_at,
  };
}

export async function searchFflDealers(options: {
  query?: string;
  state?: string;
  zip?: string;
  onFileOnly?: boolean;
  limit?: number;
}): Promise<{ dealers: FflDealerRecord[]; totalActive: number }> {
  const db = getD1();
  const limit = Math.max(1, Math.min(80, options.limit ?? 40));
  const where: string[] = ["active = 1"];
  const params: unknown[] = [];

  const state = (options.state ?? "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(state)) {
    where.push("state = ?");
    params.push(state);
  }

  const zip = (options.zip ?? "").replace(/\D/g, "").slice(0, 5);
  if (zip.length >= 3) {
    where.push("zip LIKE ?");
    params.push(`${zip}%`);
  }

  const query = (options.query ?? "").trim().slice(0, 80);
  if (query) {
    if (/^\d{3,5}$/.test(query)) {
      where.push("zip LIKE ?");
      params.push(`${query}%`);
    } else {
      const pattern = `%${query.toLowerCase()}%`;
      where.push(
        "(LOWER(business_name) LIKE ? OR LOWER(dba_name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(license_number) LIKE ?)",
      );
      params.push(pattern, pattern, pattern, pattern);
    }
  }

  if (options.onFileOnly) {
    where.push("ffl_on_file = 1");
  }

  const sql = `
    SELECT license_number, license_type, business_name, dba_name, street, city, state, zip, phone,
           latitude, longitude, ffl_on_file, preferred, transfer_fee_minor, active, updated_at
    FROM shop_ffl_dealers
    WHERE ${where.join(" AND ")}
    ORDER BY preferred DESC, ffl_on_file DESC, business_name ASC
    LIMIT ?
  `;

  const [rows, countRow] = await Promise.all([
    db
      .prepare(sql)
      .bind(...params, limit)
      .all<FflRow>(),
    db
      .prepare("SELECT COUNT(*) AS total FROM shop_ffl_dealers WHERE active = 1")
      .first<{ total: number }>(),
  ]);

  return {
    dealers: (rows.results ?? []).map(mapRow),
    totalActive: Number(countRow?.total ?? 0),
  };
}

export async function getFflDirectoryStats(): Promise<{
  totalActive: number;
  onFileCount: number;
  preferredCount: number;
  stateCount: number;
  lastUpdatedAt: string | null;
}> {
  const row = await getD1()
    .withSession("first-primary")
    .prepare(
      `SELECT
        COUNT(*) AS totalActive,
        SUM(CASE WHEN ffl_on_file = 1 THEN 1 ELSE 0 END) AS onFileCount,
        SUM(CASE WHEN preferred = 1 THEN 1 ELSE 0 END) AS preferredCount,
        COUNT(DISTINCT state) AS stateCount,
        MAX(updated_at) AS lastUpdatedAt
       FROM shop_ffl_dealers
       WHERE active = 1`,
    )
    .first<{
      totalActive: number;
      onFileCount: number | null;
      preferredCount: number | null;
      stateCount: number | null;
      lastUpdatedAt: string | null;
    }>();

  return {
    totalActive: Number(row?.totalActive ?? 0),
    onFileCount: Number(row?.onFileCount ?? 0),
    preferredCount: Number(row?.preferredCount ?? 0),
    stateCount: Number(row?.stateCount ?? 0),
    lastUpdatedAt: row?.lastUpdatedAt ?? null,
  };
}

export async function upsertFflDealerBatch(dealers: readonly FflDealerRecord[]): Promise<number> {
  if (dealers.length === 0) return 0;
  const db = getD1().withSession("first-primary");
  const now = new Date().toISOString();
  const stmt = db.prepare(
    `INSERT INTO shop_ffl_dealers (
      license_number, license_type, business_name, dba_name, street, city, state, zip, phone,
      latitude, longitude, ffl_on_file, preferred, transfer_fee_minor, active, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(license_number) DO UPDATE SET
      license_type = excluded.license_type,
      business_name = excluded.business_name,
      dba_name = excluded.dba_name,
      street = excluded.street,
      city = excluded.city,
      state = excluded.state,
      zip = excluded.zip,
      phone = excluded.phone,
      latitude = COALESCE(excluded.latitude, shop_ffl_dealers.latitude),
      longitude = COALESCE(excluded.longitude, shop_ffl_dealers.longitude),
      ffl_on_file = MAX(shop_ffl_dealers.ffl_on_file, excluded.ffl_on_file),
      preferred = MAX(shop_ffl_dealers.preferred, excluded.preferred),
      active = 1,
      updated_at = excluded.updated_at`,
  );

  const batch = dealers.map((d) =>
    stmt.bind(
      d.licenseNumber.trim().slice(0, 32),
      d.licenseType.trim().slice(0, 4) || "01",
      d.businessName.trim().slice(0, 140),
      d.dbaName.trim().slice(0, 140),
      d.street.trim().slice(0, 160),
      d.city.trim().slice(0, 80),
      d.state.trim().toUpperCase().slice(0, 2),
      d.zip.replace(/\D/g, "").slice(0, 5),
      d.phone.trim().slice(0, 32),
      d.latitude,
      d.longitude,
      d.fflOnFile ? 1 : 0,
      d.preferred ? 1 : 0,
      d.transferFeeMinor ?? null,
      now,
    ),
  );

  await db.batch(batch);
  return dealers.length;
}
