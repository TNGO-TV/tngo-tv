"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { COMMUNITY_INTERESTS, type CommunityProfile } from "../../../lib/domain/community-profile";
type ProfileResponse = { profile: CommunityProfile; profileScope: string };
function profileResponse(value: unknown): ProfileResponse {
  const data = value as Partial<ProfileResponse> | null;
  const profile = data?.profile;
  if (!profile || typeof profile.displayName !== "string" || typeof profile.bio !== "string"
    || !Array.isArray(profile.interests) || !profile.interests.every(item => typeof item === "string")
    || !Number.isSafeInteger(profile.version) || profile.version < 0
    || typeof data.profileScope !== "string" || !/^[a-f0-9]{64}$/.test(data.profileScope)) {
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
export function CommunityProfileForm() {
  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [profileScope, setProfileScope] = useState("");
  function applyProfile(value: ProfileResponse | null) {
    setProfile(value?.profile ?? null);setProfileScope(value?.profileScope ?? "");setSignedOut(value === null);setConflict(false);
  }
  useEffect(() => {
    const controller = new AbortController();
    readProfile(controller.signal).then(value => {
      if (!controller.signal.aborted) { applyProfile(value); }
    }).catch(error => {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : "Please try again.");
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);
  async function reloadProfile() {
    setBusy(true);setMessage("");
    try { applyProfile(await readProfile()); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();if (!profile || !profileScope || busy || conflict) return;
    setBusy(true);setMessage("");
    try {
      const response = await fetch("/api/account/community-profile", { method: "PUT", headers: { "content-type": "application/json", "x-tngo-profile-scope": profileScope }, body: JSON.stringify(profile) });
      if (response.status === 401) { setProfile(null);setProfileScope("");setSignedOut(true);return; }
      const data = await response.json() as ProfileResponse & { error?: string; message?: string };
      if (!response.ok) {
        if (response.status === 409) setConflict(true);
        if (data.error === "PROFILE_ACCOUNT_CHANGED") {
          setProfile(null);setProfileScope("");setSignedOut(false);
        }
        throw new Error(data.message || "Your profile could not be saved.");
      }
      const saved = profileResponse(data);
      if (saved.profileScope !== profileScope) { setProfile(null);setProfileScope("");throw new Error("Your signed-in account changed. Reload its private profile before editing."); }
      setProfile(saved.profile);setMessage("Your private profile has been saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Your profile could not be saved."); }
    finally { setBusy(false); }
  }
  if (signedOut) return <section className="communityCard"><h2>Your profile belongs to you.</h2><p>Sign in to create or update your private profile.</p><a className="communityButton" href="/sign-in?return_to=%2Faccount%2Fcommunity">Sign in</a></section>;
  if (!profile) return <section className="communityCard" aria-busy={busy}><p role="status">{message || (busy ? "Loading your profile…" : "Your profile is temporarily unavailable. Please try again.")}</p>{!busy && <button onClick={reloadProfile}>{conflict ? "Reload saved profile" : "Try again"}</button>}</section>;
  return <div className="communityProfileGrid"><form className="communityCard" onSubmit={save} aria-busy={busy}>
    <h2>Your introduction</h2>
    <label htmlFor="community-name">Display name</label>
    <input id="community-name" value={profile.displayName} required minLength={2} maxLength={50} autoComplete="nickname" disabled={busy} onChange={event => setProfile({ ...profile, displayName: event.target.value })} aria-describedby="community-name-help" />
    <p id="community-name-help" className="communityHint">Choose the name you want to use. It does not have to be your legal name.</p>
    <label htmlFor="community-bio">A little about you <span>(optional)</span></label>
    <textarea id="community-bio" value={profile.bio} maxLength={300} rows={3} disabled={busy} onChange={event => setProfile({ ...profile, bio: event.target.value })} />
    <fieldset disabled={busy}><legend>Your interests <span>Choose up to five</span></legend><div className="communityInterests">{COMMUNITY_INTERESTS.map(interest => <label key={interest.id}><input type="checkbox" checked={profile.interests.includes(interest.id)} disabled={!profile.interests.includes(interest.id) && profile.interests.length >= 5} onChange={event => setProfile({ ...profile, interests: event.target.checked ? [...profile.interests, interest.id] : profile.interests.filter(id => id !== interest.id) })} /><span>{interest.label}</span></label>)}</div></fieldset>
    <button className="communityButton" type="submit" disabled={busy || conflict}>{busy ? "Saving…" : "Save private profile"}</button>
    {conflict && <button type="button" onClick={reloadProfile} disabled={busy}>Reload saved profile</button>}
    <p role="status" className="communityStatus">{message}</p>
  </form><aside className="communityCard communityPrivacy"><span className="communityPrivateLabel">PRIVATE TO YOU</span><h2>A considered introduction.</h2><p>Your profile is saved privately while we prepare the TNGO community. It is not listed in a member directory or visible to other members.</p><p>Request an identity review below. Community participation is not open yet. Saving a profile does not verify your identity or start a paid membership.</p><Link href="/legal/privacy">How we handle your information</Link></aside></div>;
}
