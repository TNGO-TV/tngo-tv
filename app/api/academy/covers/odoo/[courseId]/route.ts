import { getOdooPublishedCourse } from "../../../../../../lib/server/odoo/catalogue";
import { odooTestCopy } from "../../../../../../lib/server/odoo-test-copy";
export async function GET(_request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!/^odoo_[1-9]\d*$/.test(courseId)) return new Response(null, { status: 404 });
  const course = await getOdooPublishedCourse(courseId, "id");
  if (!course) return new Response(null, { status: 404 });
  const image = (await odooTestCopy<Array<{ image_1920: string | false }>>("slide.channel", "search_read", { domain: [["id", "=", Number(courseId.slice(5))]], fields: ["image_1920"], limit: 1 }))[0]?.image_1920;
  if (!image || image.length > 16_000_000) return new Response(null, { status: 404 });
  const bytes = Uint8Array.from(atob(image), (character) => character.charCodeAt(0));
  const type = bytes[0] === 255 && bytes[1] === 216 ? "image/jpeg" : bytes[0] === 137 && bytes[1] === 80 ? "image/png" : null;
  if (!type) return new Response(null, { status: 404 });
  return new Response(bytes, { headers: { "content-type": type, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
}
