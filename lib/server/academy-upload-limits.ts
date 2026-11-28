import { getD1 } from "../../db";
import { AcademyStudioInputError } from "./academy-studio";

/** One atomic D1 upsert, fixed key per subject; no client IP/header identities. */
export async function consumeAcademyLimit(key: string, limit: number, seconds: number) {
  const now = Math.floor(Date.now() / 1000);
  const row = await getD1()
    .prepare(
      `INSERT INTO academy_upload_limits(key,hits,reset_at) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN reset_at<=? THEN 1 ELSE hits+1 END,
      reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END
    WHERE reset_at<=? OR hits<? RETURNING hits`,
    )
    .bind(key, now + seconds, now, now, now, limit)
    .first();
  if (!row)
    throw new AcademyStudioInputError(
      "ACADEMY_UPLOAD_RATE_LIMIT",
      "Too many upload actions. Wait before trying again.",
      429,
    );
}
