import { getD1 } from "../../../../../../db";
import { getCustomerContext } from "../../../../../../lib/server/customer-context";
import { requireSameOrigin } from "../../../../../../lib/server/request";
import { CommerceError } from "../../../../../../lib/domain/commerce-policy";
import { OdooBridgeBodyError, readOdooBridgeJson } from "../../../../../../lib/server/odoo-bridge-body";
import { createInstructorAvailability } from "../../../../../../lib/server/instructor-availability";
import { createTngoNativeCommerceInterface } from "../../../../../../lib/server/odoo-native-commerce";
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
 if (!getCustomerContext()?.user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
 const denied = requireSameOrigin(request);
 if (denied) { for (const [key,value] of Object.entries(headers)) denied.headers.set(key,value); return denied; }
 try {
  if (new URL(request.url).search) throw new CommerceError("AVAILABILITY_QUERY_INVALID");
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) throw new CommerceError("JSON_REQUIRED");
  const input = await readOdooBridgeJson(request, 2048);
  const db = getD1().withSession("first-primary");
  // The native factory exposes its existing availability capability. A provider and
  // server-owned account/offering mappings must be installed before it returns slots.
  const native = createTngoNativeCommerceInterface({ db });
  const service = createInstructorAvailability({ db, native: native.bookings.availability, canReserve: native.capabilities?.bookingReservations === "configured", readiness: native.bookings.readiness });
  return Response.json(await service.get((await context.params).slug, input), { headers });
 } catch (error) {
  return Response.json({ code: error instanceof CommerceError || error instanceof OdooBridgeBodyError ? error.code : "AVAILABILITY_UNAVAILABLE" },
   { status: error instanceof CommerceError ? error.status : error instanceof OdooBridgeBodyError ? error.code === "PAYLOAD_TOO_LARGE" ? 413 : 400 : 503, headers });
 }
}
