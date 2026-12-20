import { getD1 } from "../../db";
import { wroteRow } from "./d1-changes";
import { academyLeadEmail } from "./academy-lead-email";
import { sha256Hex } from "./crypto";
import { academyFailure, rawCourse } from "./academy-d1";
export async function academyLeadRateLimit(identity: string) {
  const key = await sha256Hex(identity),
    window = Math.floor(Date.now() / 3600000);
  const result = await getD1()
    .prepare(
      "INSERT INTO academy_lead_rate_limits(key_hash,window,count) VALUES(?,?,1) ON CONFLICT(key_hash,window) DO UPDATE SET count=count+1 WHERE count<10 RETURNING count",
    )
    .bind(key, window)
    .first<{ count: number }>();
  if (!result) return academyFailure("Please try later.", 429);
}
export async function notifyAcademyLead(id: string) {
  const lead = await getD1()
    .prepare(
      "SELECT id,kind FROM course_leads WHERE id=? AND organization_id='org_tngo' AND email_status<>'sent'",
    )
    .bind(id)
    .first<{ id: string; kind: string }>();
  if (!lead) return;
  const sent = await academyLeadEmail().send(lead);
  await getD1()
    .prepare("UPDATE course_leads SET email_status=? WHERE id=?")
    .bind(sent ? "sent" : "failed", id)
    .run();
}
export async function createD1Lead(input: {
  id?: string;
  courseId?: string;
  accountUserId?: string | null;
  /** Legacy caller field; contact data is never retained in an operational lead. */
  email?: string;
  kind: "free_lesson" | "instructor" | "enquiry";
  message?: string;
}) {
  if (
    typeof input.accountUserId !== "string" ||
    !input.accountUserId ||
    input.accountUserId !== input.accountUserId.trim() ||
    input.accountUserId.length > 200 ||
    input.accountUserId.includes("@")

  )
    return academyFailure("A signed-in account is required.", 401);
  if ((input.message?.length ?? 0) > 10000) return academyFailure("Invalid enquiry.", 400);
  if (input.courseId && !(await rawCourse(input.courseId))) return academyFailure();
  const id = input.id ?? `lead_${crypto.randomUUID()}`;
  const result = await getD1()
    .prepare(
      "INSERT OR IGNORE INTO course_leads(id,organization_id,course_id,account_user_id,email,kind,message) VALUES(?,'org_tngo',?,?,?,?,?)",
    )
    .bind(id, input.courseId ?? null, input.accountUserId, "", input.kind, input.message ?? "")

    .run();
  if (wroteRow(result)) await notifyAcademyLead(id);
  return { id, status: "submitted" as const };
}
