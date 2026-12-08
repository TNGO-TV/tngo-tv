import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";
import { CommunityProfileError, validateCommunityProfile, type CommunityProfile } from "../domain/community-profile";
import { wroteRow } from "./d1-changes";

// The scope binds an open edit to the account that loaded it. It is not an
// authentication credential; every request still requires the verified session.
export function communityProfileScope(accountUserId: string): Promise<string> {
  return sha256Hex(JSON.stringify(["tngo-private-community-profile-v1", accountUserId]));
}

// Private preferences only. Email verification does not establish personhood,
// paid membership, public visibility or permission to participate.
export async function getCommunityProfile(accountUserId: string): Promise<CommunityProfile> {
  const row = await getD1().prepare(`SELECT display_name AS displayName, bio, interests_json AS interestsJson, version
    FROM community_member_profiles WHERE account_user_id=?`).bind(accountUserId)
    .first<{ displayName: string; bio: string; interestsJson: string; version: number }>();
  return row ? { displayName: row.displayName, bio: row.bio, interests: JSON.parse(row.interestsJson), version: row.version }
    : { displayName: "", bio: "", interests: [], version: 0 };
}
export async function saveCommunityProfile(accountUserId: string, input: unknown): Promise<CommunityProfile> {
  const profile = validateCommunityProfile(input);
  const now = new Date().toISOString();
  const result = profile.version === 0
    ? await getD1().prepare(`INSERT INTO community_member_profiles
      (account_user_id,display_name,bio,interests_json,version,created_at,updated_at)
      VALUES (?,?,?,?,1,?,?) ON CONFLICT(account_user_id) DO NOTHING`)
      .bind(accountUserId, profile.displayName, profile.bio, JSON.stringify(profile.interests), now, now).run()
    : await getD1().prepare(`UPDATE community_member_profiles SET display_name=?,bio=?,interests_json=?,version=version+1,updated_at=?
      WHERE account_user_id=? AND version=?`)
      .bind(profile.displayName, profile.bio, JSON.stringify(profile.interests), now, accountUserId, profile.version).run();
  if (!wroteRow(result)) throw new CommunityProfileError("PROFILE_CONFLICT", "Your profile changed in another window. Reload the saved profile before trying again.", 409);
  return { ...profile, version: profile.version + 1 };
}
