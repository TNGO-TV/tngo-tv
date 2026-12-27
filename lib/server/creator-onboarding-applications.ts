import { getD1 } from "../../db";
import {
  normalizeCreatorApplication,
  validateCreatorApplication,
  EMPTY_CREATOR_APPLICATION,
} from "../domain/creator-onboarding";
import { actorEmail, actorUserId, apiError, requireSameOrigin } from "./request";
import { BrandStudioInputError, brandStudioError, readBoundedJson } from "./brand-studio";
import { sha256Hex } from "./crypto";
import { channelSecretEncryptionConfigured, sealChannelSecret } from "./channel-secret-envelope";
const CANONICAL_CREATOR_SUBJECT = /^(?:clerk:user_[A-Za-z0-9]+|trigger:[A-Za-z0-9._:-]{1,180})$/;

export async function submitCreatorApplication(request: Request) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;
  const accountUserId = actorUserId();
  if (!accountUserId || !CANONICAL_CREATOR_SUBJECT.test(accountUserId))
    return apiError("CREATOR_SIGN_IN_REQUIRED", "Sign in to continue.", 401);
  // Operational records remain contact-free for Trigger sessions (02/W28).
  const email = accountUserId.startsWith("trigger:") ? "" : actorEmail();
  try {
    const key = request.headers.get("idempotency-key") ?? "";
    if (!/^[A-Za-z0-9_.:-]{16,128}$/.test(key))
      throw new BrandStudioInputError("SUBMISSION_KEY_REQUIRED", "Refresh this form.");
    const body = await readBoundedJson<Record<string, unknown>>(request, 8192);
    const fields = new Set([...Object.keys(EMPTY_CREATOR_APPLICATION), "consentConfirmed"]);
    if (Object.keys(body).some((field) => !fields.has(field)) || body.consentConfirmed !== true)
      throw new BrandStudioInputError("APPLICATION_INVALID", "Check these details.");
    const value = normalizeCreatorApplication(body);
    const errors = validateCreatorApplication(value);
    if (Object.keys(errors).length)
      return Response.json(
        { error: "APPLICATION_INVALID", fields: errors },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    const db = getD1();
    const requestKey = await sha256Hex(`${accountUserId}\n${key}`);
    const hash = await sha256Hex(JSON.stringify(value));
    const existing = await db
      .prepare(
        "SELECT id,payload_sha256 AS hash FROM creator_onboarding_applications WHERE request_key=? AND account_user_id=?",
      )
      .bind(requestKey, accountUserId)
      .first<{ id: string; hash: string }>();
    if (existing) {
      if (existing.hash !== hash)
        throw new BrandStudioInputError("APPLICATION_CHANGED", "Refresh this form.", 409);
      return Response.json(
        { accepted: true, reference: existing.id, status: "pending_review", studioPath: null },
        { headers: { "cache-control": "private, no-store" } },
      );
    }
    const conflict = await db
      .prepare(
        "SELECT 1 AS taken FROM channels WHERE slug=? UNION ALL SELECT 1 FROM creator_onboarding_applications WHERE handle=? OR account_user_id=? LIMIT 1",
      )
      .bind(value.handle, value.handle, accountUserId)
      .first();
    if (conflict)
      throw new BrandStudioInputError("APPLICATION_EXISTS", "Check your application.", 409);
    const id = `creator_application_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const payouts = {
      country: value.payoutCountry,
      accountHolder: value.accountHolder,
      bankAccount: value.bankAccount,
      taxInformation: value.taxInformation,
    };
    let envelope: string | null = null;
    if (Object.values(payouts).some(Boolean)) {
      if (!channelSecretEncryptionConfigured())
        throw new BrandStudioInputError("PAYOUT_DETAILS_UNAVAILABLE", "Details unavailable.", 503);
      envelope = JSON.stringify(
        await sealChannelSecret(
          {
            organizationId: "org_tngo",
            channelId: id,
            provider: "creator_onboarding",
            subjectId: accountUserId,
            purpose: "payout_details",
            version: 1,
          },
          payouts,
        ),
      );
    }
    await db
      .prepare(
        `INSERT INTO creator_onboarding_applications(id,account_user_id,email,display_name,handle,country,channel_name,about,website,payout_envelope_json,request_key,payload_sha256,consent_at,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        accountUserId,
        email,
        value.displayName,
        value.handle,
        value.country,
        value.channelName,
        value.about,
        value.website,
        envelope,
        requestKey,
        hash,
        now,
        now,
      )
      .run();
    return Response.json(
      { accepted: true, reference: id, status: "pending_review", studioPath: null },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return brandStudioError(error);
  }
}
