import { getD1 } from '../../../../db';
import { requireStudioOwner } from '../../../../lib/server/studio';
import { getOdooEnquiryQueueHealth } from '../../../../lib/server/odoo-enquiry-delivery';

const headers = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  try {
    return Response.json(await getOdooEnquiryQueueHealth(getD1().withSession('first-primary')), { headers });
  } catch {
    return Response.json({ ok: false, code: 'QUEUE_UNAVAILABLE' }, { status: 503, headers });
  }
}
