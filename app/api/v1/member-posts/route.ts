import { getCustomerContext } from "../../../../lib/server/customer-context";
import { MEMBER_ACCOUNT, MemberPostError } from "../../../../lib/domain/member-post";
import { listOwnMemberPosts, recordMemberPost } from "../../../../lib/server/member-posts";
import { apiError, requireSameOrigin } from "../../../../lib/server/request";

const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

function memberAccount() {
  const user = getCustomerContext()?.user;
  if (!user || user.provider !== "clerk" || !MEMBER_ACCOUNT.test(user.accountUserId)) return "";
  return user.accountUserId;
}

function message(code: string) {
  if (code === "POST_INVALID") return "Write a short post and try again.";
  if (code === "POST_CONFLICT") return "That post was already saved with different text.";
  if (code === "MEMBER_REQUIRED") return "Sign in to post.";
  return "The post could not be saved.";
}

export async function GET() {
  const accountUserId = memberAccount();
  if (!accountUserId) return apiError("AUTHENTICATION_REQUIRED", "Sign in to post.", 401);
  try {
    return Response.json({ posts: await listOwnMemberPosts(accountUserId) }, { headers });
  } catch (error) {
    if (error instanceof MemberPostError) return apiError(error.code, message(error.code), error.status);
    return apiError("POST_UNAVAILABLE", "The post could not be saved.", 503);
  }
}

export async function POST(request: Request) {
  const accountUserId = memberAccount();
  if (!accountUserId) return apiError("AUTHENTICATION_REQUIRED", "Sign in to post.", 401);
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  if (request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    return apiError("POST_INVALID", "Write a short post and try again.", 415);
  }
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  try {
    const raw = await request.text();
    if (raw.length > 2048) return apiError("POST_INVALID", "Write a short post and try again.", 413);
    const input = JSON.parse(raw) as unknown;
    if (!input || typeof input !== "object" || Array.isArray(input)) return apiError("POST_INVALID", "Write a short post and try again.", 400);
    const record = input as Record<string, unknown>;
    if (Object.keys(record).join(",") !== "body" || typeof record.body !== "string") {
      return apiError("POST_INVALID", "Write a short post and try again.", 400);
    }
    const body = record.body;
    const saved = await recordMemberPost(accountUserId, body, idempotencyKey);
    return Response.json(
      { id: saved.id, body: saved.body, hashtags: saved.hashtags, links: saved.links, writtenAt: saved.writtenAt, replayed: saved.replayed },
      { status: saved.replayed ? 200 : 201, headers },
    );
  } catch (error) {
    if (error instanceof SyntaxError) return apiError("POST_INVALID", "Write a short post and try again.", 400);
    if (error instanceof MemberPostError) return apiError(error.code, message(error.code), error.status);
    return apiError("POST_UNAVAILABLE", "The post could not be saved.", 503);
  }
}
