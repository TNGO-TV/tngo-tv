/** Account erasure runs through the authenticated Trigger lifecycle. */
export function POST() {
  return new Response(null, { status: 410, headers: { "Cache-Control": "no-store" } });
}
