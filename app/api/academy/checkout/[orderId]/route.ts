export function GET() {
  return Response.json(
    { message: "This endpoint is retired." },
    { status: 410, headers: { "cache-control": "no-store" } },
  );
}
