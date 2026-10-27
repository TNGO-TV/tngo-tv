import { AcademyLearnerInputError } from "../academy-learner";
import { odooTestCopy } from "../odoo-test-copy";
/** The caller authorizes the exact slide before reading its binary. */
export async function authorizedOdooLessonFile(slideId: number, resource: string | null) {
  if (resource && !/^[1-9]\d*$/.test(resource)) throw new AcademyLearnerInputError("ACADEMY_RESOURCE_INVALID", "Invalid resource.", 400);
  const rows = resource
      ? await odooTestCopy<Array<{ data?: string; binary_content?: string }>>("slide.slide.resource", "search_read", { domain: [["id", "=", Number(resource)], ["slide_id", "=", slideId], ["resource_type", "=", "file"]], fields: ["data"], limit: 1 })
      : await odooTestCopy<Array<{ data?: string; binary_content?: string }>>("slide.slide", "search_read", { domain: [["id", "=", slideId]], fields: ["binary_content"], limit: 1 });
  const content = rows[0]?.data || rows[0]?.binary_content;
  if (!content || content.length > 32_000_000) throw new AcademyLearnerInputError("ACADEMY_RESOURCE_UNAVAILABLE", "Resource unavailable.", 404);
  const bytes = Uint8Array.from(atob(content), (character) => character.charCodeAt(0));
  const pdf = new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const imageType = png ? "image/png" : jpeg ? "image/jpeg" : null;
  return new Response(bytes, { headers: { "content-type": pdf ? "application/pdf" : imageType || "application/octet-stream", "content-disposition": `${(pdf || imageType) && !resource ? "inline" : "attachment"}; filename="resource${pdf ? ".pdf" : ""}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" } });
}
