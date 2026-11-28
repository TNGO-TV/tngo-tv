"use client";
import { useEffect, useState, type FormEvent } from "react";
import { COMMUNITY_INTERESTS, type CommunityProfile } from "../../../lib/domain/community-profile";
type ProfileResponse = { profile: CommunityProfile; profileScope: string };
function profileResponse(value: unknown): ProfileResponse {
  const data = value as Partial<ProfileResponse> | null;
  const profile = data?.profile;
  if (
    !profile ||
    typeof profile.displayName !== "string" ||
    typeof profile.bio !== "string" ||
    !Array.isArray(profile.interests) ||
    !profile.interests.every((item) => typeof item === "string") ||
    !Number.isSafeInteger(profile.version) ||
    profile.version < 0 ||
    typeof data.profileScope !== "string" ||
    !/^[a-f0-9]{64}$/.test(data.profileScope)
  ) {
    throw new Error("We could not confirm your profile. Reload it before trying again.");
  }
  return data as ProfileResponse;
}
async function readProfile(signal?: AbortSignal): Promise<ProfileResponse | null> {
  const response = await fetch("/api/account/community-profile", { cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Your profile is temporarily unavailable. Please try again.");
  return profileResponse(await response.json());
}
/** The member's private community profile: load, edit and save. */
export function useCommunityProfile() {
  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [profileScope, setProfileScope] = useState("");
  function applyProfile(value: ProfileResponse | null) {
    setProfile(value?.profile ?? null);
    setProfileScope(value?.profileScope ?? "");
    setSignedOut(value === null);
    setConflict(false);
  }
  useEffect(() => {
    const controller = new AbortController();
    readProfile(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          applyProfile(value);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setMessage(error instanceof Error ? error.message : "Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, []);
  async function reloadProfile() {
    setBusy(true);
    setMessage("");
    try {
      applyProfile(await readProfile());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!profile || !profileScope || busy || conflict) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/account/community-profile", {
        method: "PUT",
        headers: { "content-type": "application/json", "x-tngo-profile-scope": profileScope },
        body: JSON.stringify(profile),
      });
      if (response.status === 401) {
        setProfile(null);
        setProfileScope("");
        setSignedOut(true);
        return;
      }
      const data = (await response.json()) as ProfileResponse & {
        error?: string;
        message?: string;
      };
      if (!response.ok) {
        if (response.status === 409) setConflict(true);
        if (data.error === "PROFILE_ACCOUNT_CHANGED") {
          setProfile(null);
          setProfileScope("");
          setSignedOut(false);
        }
        throw new Error(data.message || "Your profile could not be saved.");
      }
      const saved = profileResponse(data);
      if (saved.profileScope !== profileScope) {
        setProfile(null);
        setProfileScope("");
        throw new Error(
          "Your signed-in account changed. Reload its private profile before editing.",
        );
      }
      setProfile(saved.profile);
      setMessage("Your private profile has been saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your profile could not be saved.");
    } finally {
      setBusy(false);
    }
  }
  return { profile, setProfile, message, busy, signedOut, conflict, reloadProfile, save };
}
export { COMMUNITY_INTERESTS };
