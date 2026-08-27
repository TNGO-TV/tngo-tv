export function actorEmail(request: Request) {
  return request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase() ?? "";
}

export function requireActor(request: Request) {
  const actor = actorEmail(request);
  if (!actor) {
    return {
      actor: null,
      response: Response.json(
        { error: "AUTHENTICATION_REQUIRED", message: "A signed-in owner is required." },
        { status: 401 },
      ),
    } as const;
  }

  return { actor, response: null } as const;
}

export function requestId(request: Request) {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export function apiError(code: string, message: string, status = 400) {
  return Response.json({ error: code, message }, { status });
}
