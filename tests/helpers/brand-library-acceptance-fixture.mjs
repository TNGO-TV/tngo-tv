import { publicProfileFixture } from "./public-profile-fixture.mjs";
import { load, insert } from "./studios-fixture.mjs";

// Only identity/provider ingress is synthetic. Real middleware, handlers and migrated SQLite run below.
export async function brandLibraryAcceptanceFixture() {
  const f = await publicProfileFixture();
  const slug = "new-manufacturer";
  const identity = { email: "owner@fixture.test", accountUserId: "fixture-owner" };
  const deps = {
    getD1: () => f.db,
    getCustomerContext: () => ({ user: identity.email ? { ...identity } : null }),
    ownerIdentityAllowed: (email) => email === "owner@fixture.test",
    ...(await load("lib/server/crypto.ts")),
  };
  for (const file of [
    "lib/server/request.ts",
    "lib/server/brand-studio.ts",
    "lib/server/studio.ts",
    "lib/domain/channel-studio.ts",
    "lib/server/brand-capabilities.ts",
    "lib/server/brand-public-profiles.ts",
    "lib/domain/manufacturer-channels.ts",
    "lib/server/founding-brand-channels.ts",
    "lib/server/brand-video-library.ts",
    "lib/server/short-form-video.ts",
    "lib/domain/original-video-selection.ts",
    "lib/domain/founding-brand-media-review.ts",
    "lib/server/media-review-channels.ts",
    "lib/server/media-review.ts",
  ])
    Object.assign(deps, await load(file, deps));
  // This declares a fake provider capability for short-form public projection only. No provider request or HLS playback is performed.
  deps.muxPlaybackConfigured = () => true;
  insert(f.raw, "organization_memberships", {
    id: "fixture-owner",
    organization_id: "org_tngo",
    account_user_id: identity.accountUserId,
    user_email: identity.email,
    role: "owner",
    status: "active",
  });
  for (const [id, email, role] of [
    ["editor", "editor@fixture.test", "brand_editor"],
    ["viewer", "viewer@fixture.test", "brand_viewer"],
  ]) {
    insert(f.raw, "channel_invitations", {
      id: "invite-" + id,
      organization_id: "org_tngo",
      channel_id: f.channelId,
      invited_email: email,
      role,
      token_sha256: (id === "editor" ? "a" : "b").repeat(64),
      status: "accepted",
      accepted_by: email,
      accepted_at: "2026-10-08T01:00:00Z",
      expires_at: "2099-01-01",
      invited_by: "owner@fixture.test",
    });
    insert(f.raw, "channel_memberships", {
      id: "fixture-" + id,
      organization_id: "org_tngo",
      channel_id: f.channelId,
      user_email: email,
      account_user_id: "fixture-" + id,
      role,
      status: "active",
      invitation_id: "invite-" + id,
      invited_by: "owner@fixture.test",
      invited_at: "2026-10-08T01:00:00Z",
      activated_by: "owner@fixture.test",
      activated_at: "2026-10-08T01:00:00Z",
    });
  }
  for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
  await deps.saveBrandPublicProfile(
    f.channelId,
    "editor@fixture.test",
    f.request,
    {
      expectedVersion: 0,
      ...f.draft,
      description: "Synthetic Brand acceptance fixture. All films use inert test media.",
    },
    "brand_editor",
  );
  const editorial = [];
  const ids = {
    featured: [],
    product: [],
    instructional: ["instruction_01"],
    experiences: ["experience_01"],
    flares: ["flare_01"],
    private: ["private_01"],
  };
  function media(id, title, { short = false, privateMedia = false } = {}) {
    insert(f.raw, "official_channel_media", {
      id,
      organization_id: "org_tngo",
      channel_id: f.channelId,
      source_file_id: id,
      title: id + ".mp4",
      description: "Synthetic acceptance fixture using existing system-test.mp4.",
      mime_type: "video/mp4",
      media_kind: "video",
      orientation: short ? "portrait" : "landscape",
      inclusion_status: privateMedia ? "included_private" : "included_public",
      release_status: privateMedia ? "draft_only" : "public_preview",
      public_approved_at: privateMedia ? null : "2026-10-08T01:00:00Z",
    });
    editorial.push({ id, title });
    insert(f.raw, "official_channel_media_playback", {
      media_id: id,
      playback_status: "stream_ready",
      source_kind: "mux",
      preview_path: null,
    });
    insert(f.raw, "media_assets", {
      id: "asset_" + id,
      organization_id: "org_tngo",
      kind: "video",
      status: "ready",
      video_provider: "mux",
      provider_asset_id: "provider_" + id,
      stream_access_policy: "signed_required",
      filename: id + ".mp4",
      mime_type: "video/mp4",
      created_by: "editor@fixture.test",
    });
    f.raw
      .prepare("UPDATE official_channel_media SET archive_asset_id=? WHERE id=?")
      .run("asset_" + id, id);
    insert(f.raw, "media_asset_mux_playback", {
      asset_id: "asset_" + id,
      organization_id: "org_tngo",
      mux_asset_id: "provider_" + id,
      playback_id: "playback_" + id,
      playback_policy: "signed",
      status: "ready",
    });
    insert(f.raw, "media_asset_video_metadata", {
      asset_id: "asset_" + id,
      organization_id: "org_tngo",
      provider_asset_id: "provider_" + id,
      width: short ? 1080 : 1920,
      height: short ? 1920 : 1080,
      duration_ms: 10000,
      verified_at: "synthetic-provider-ingress",
    });
    insert(f.raw, "media_uploads", {
      id: "upload_" + id,
      organization_id: "org_tngo",
      channel_id: f.channelId,
      target_media_id: id,
      asset_id: "asset_" + id,
      initiated_by: "editor@fixture.test",
      rights_confirmed: 1,
      public_release_confirmed: 1,
      music_rights_status: "licensed",
      idempotency_key: id,
      storage_key: id,
      provider_upload_id: id,
    });
  }
  for (const prefix of ["featured", "product"])
    for (let i = 1; i <= 13; i++) {
      const id = prefix + "_" + String(i).padStart(2, "0");
      ids[prefix].push(id);
      media(id, "Synthetic " + prefix + " " + String(i).padStart(2, "0"));
    }
  media("instruction_01", "Synthetic instruction");
  media("experience_01", "Synthetic experience");
  media("flare_01", "Synthetic Flare", { short: true });
  media("private_01", "Synthetic private film", { privateMedia: true });
  const routes = {};
  for (const [key, file] of Object.entries({
    capacityList: "app/api/studio/brand-capabilities/route.ts",
    capacity: "app/api/studio/brand-capabilities/[slug]/route.ts",
    profile: "app/api/brand-studio/channels/[slug]/public-profile/route.ts",
    review: "app/api/studio/brand-public-profiles/[slug]/route.ts",
    editorial: "app/api/studio/media-review/[mediaId]/route.ts",
    library: "app/api/brand-studio/channels/[slug]/official-media/[mediaId]/library/route.ts",
    public: "app/api/v1/channels/[slug]/official-media/route.ts",
  }))
    routes[key] = await load(file, deps);
  const request = (path, method = "GET", body) =>
    new Request("http://fixture.test" + path, {
      method,
      headers: { origin: "http://fixture.test", "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  async function dispatch(req) {
    const path = new URL(req.url).pathname;
    let match,
      key,
      params = {};
    if (path === "/api/studio/brand-capabilities") key = "capacityList";
    else if ((match = path.match(/^\/api\/studio\/brand-capabilities\/([^/]+)$/))) {
      key = "capacity";
      params = { slug: match[1] };
    } else if ((match = path.match(/^\/api\/studio\/media-review\/([^/]+)$/))) {
      key = "editorial";
      params = { mediaId: match[1] };
    } else if ((match = path.match(/^\/api\/studio\/brand-public-profiles\/([^/]+)$/))) {
      key = "review";
      params = { slug: match[1] };
    } else if ((match = path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/public-profile$/))) {
      key = "profile";
      params = { slug: match[1] };
    } else if (
      (match = path.match(
        /^\/api\/brand-studio\/channels\/([^/]+)\/official-media\/([^/]+)\/library$/,
      ))
    ) {
      key = "library";
      params = { slug: match[1], mediaId: match[2] };
    } else if ((match = path.match(/^\/api\/v1\/channels\/([^/]+)\/official-media$/))) {
      key = "public";
      params = { slug: match[1] };
    }
    if (!key || !routes[key][req.method]) return new Response(null, { status: 404 });
    return routes[key][req.method](req, { params: Promise.resolve(params) });
  }
  const setIdentity = (kind) =>
    Object.assign(
      identity,
      kind === "signed-out"
        ? { email: "", accountUserId: "" }
        : { email: kind + "@fixture.test", accountUserId: "fixture-" + kind },
    );
  const categoryPath = (id) =>
    "/api/brand-studio/channels/" + slug + "/official-media/" + id + "/library";
  return {
    ...f,
    deps,
    slug,
    identity,
    setIdentity,
    ids,
    editorial,
    routes,
    dispatch,
    request,
    categoryPath,
    async bootstrap(req, id) {
      const auth = await deps.requireBrandChannel(req, slug);
      if (auth.response) return auth.response;
      const details = id ? await deps.getVideoDetails(f.channelId, id) : null;
      return Response.json({
        details,
        canEdit: ["owner", "brand_admin", "brand_editor"].includes(auth.channel.role),
        isOwner: auth.channel.role === "owner",
      });
    },
  };
}
