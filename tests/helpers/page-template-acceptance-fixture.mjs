import { brandLibraryAcceptanceFixture } from "./brand-library-acceptance-fixture.mjs";
import { load, insert } from "./studios-fixture.mjs";
import {
  createStudioTemplateDraft,
  listStudioTemplates,
} from "../../lib/domain/studio-templates/index.js";

// Actual services/guards/routes on migrated SQLite. Only verified identity ingress and prerequisite identities are synthetic.
export async function pageTemplateAcceptanceFixture() {
  const f = await brandLibraryAcceptanceFixture(),
    deps = f.deps;
  f.db.withSession = () => f.db;
  const channels = {
    brand: f.channelId,
    creator: "template-creator",
    business: "template-business",
    instructor: "channel_instructor_fixture-0000000000000001",
  };
  const slugs = {
    brand: f.slug,
    creator: channels.creator,
    business: channels.business,
    instructor: "template-instructor",
  };
  function memberships(channelId) {
    for (const [kind, role] of [
      ["editor", "brand_editor"],
      ["viewer", "brand_viewer"],
      ["revocable390", "brand_editor"],
      ["revocable1440", "brand_editor"],
    ]) {
      if (channelId === channels.brand && ["editor", "viewer"].includes(kind)) continue;
      const id = kind + "-" + channelId,
        email = kind + "@fixture.test";
      insert(f.raw, "channel_invitations", {
        id: "invite-" + id,
        organization_id: "org_tngo",
        channel_id: channelId,
        invited_email: email,
        role,
        token_sha256: Buffer.from(id).toString("hex").padEnd(64, "a").slice(0, 64),
        status: "accepted",
        accepted_by: email,
        accepted_at: "2026-10-08T01:00:00Z",
        expires_at: "2099-01-01",
        invited_by: "owner@fixture.test",
      });
      insert(f.raw, "channel_memberships", {
        id,
        organization_id: "org_tngo",
        channel_id: channelId,
        user_email: email,
        account_user_id: "fixture-" + kind,
        role,
        status: "active",
        invitation_id: "invite-" + id,
        invited_by: "owner@fixture.test",
        invited_at: "2026-10-08T01:00:00Z",
        activated_by: "owner@fixture.test",
        activated_at: "2026-10-08T01:00:00Z",
      });
    }
  }
  memberships(channels.brand);
  for (const kind of ["creator", "business", "instructor"]) {
    insert(f.raw, "channels", {
      id: channels[kind],
      organization_id: "org_tngo",
      slug: slugs[kind],
      name: "Synthetic " + kind,
      channel_type: kind,
      verification_status: "verified",
      publishing_status: "active",
      version: 1,
    });
    insert(f.raw, "channel_studio_workspaces", {
      channel_id: channels[kind],
      organization_id: "org_tngo",
      status: "active",
      template_key: "standard_channel_v1",
      template_version: 1,
      terms_version: "manufacturer_media_terms_v1",
      created_by: "owner@fixture.test",
      updated_by: "owner@fixture.test",
      version: 1,
    });
    memberships(channels[kind]);
  }
  insert(f.raw, "academy_instructor_profiles", {
    channel_id: channels.instructor,
    organization_id: "org_tngo",
    display_name: "Synthetic instructor",
    headline: "Synthetic teaching profile for private acceptance only.",
    verification_status: "pending",
    status: "draft",
    created_by: "owner@fixture.test",
    updated_by: "owner@fixture.test",
  });
  for (const file of [
    "lib/server/creator-public-profiles.ts",
    "lib/server/business-public-profiles.ts",
    "lib/server/academy-studio.ts",
    "lib/domain/academy.ts",
    "lib/domain/page-templates.ts",
    "lib/server/page-template-workspaces.ts",
    "lib/domain/content-limits.ts",
    "lib/domain/community-profile.ts",
    "lib/server/community-profile.ts",
    "lib/domain/paywall/index.ts",
    "lib/auth/customer.ts",
  ])
    Object.assign(deps, await load(file, deps));
  Object.assign(deps, {
    AcademyStudioInputError: deps.BrandStudioInputError,
    readAcademyStudioJson: deps.readBoundedJson,
    createStudioTemplateDraft,
    listStudioTemplates,
    stripeTestConfigurationStatus: () => ({
      apiKeyConfigured: false,
      webhookConfigured: false,
      enabled: false,
      checkoutConfigured: false,
    }),
  });
  Object.assign(
    deps,
    await load("app/customer-auth.ts", {
      ...deps,
      getChatGPTUser: () => null,
      redirect: (location) => {
        throw Object.assign(Error("Sign in required"), { status: 302, location });
      },
    }),
  );
  const routes = {};
  for (const [key, file] of Object.entries({
    creator: "app/api/brand-studio/channels/[slug]/creator-profile/route.ts",
    business: "app/api/brand-studio/channels/[slug]/business-profile/route.ts",
    personal: "app/api/account/community-profile/route.ts",
    academy: "app/api/academy-studio/session/route.ts",
    instructorReview: "app/api/academy-studio/instructors/[channelId]/review/route.ts",
  }))
    routes[key] = await load(file, deps);
  const approved = await routes.instructorReview.POST(
    new Request("http://fixture.test/api/review", {
      method: "POST",
      headers: {
        origin: "http://fixture.test",
        "content-type": "application/json",
        "idempotency-key": "fixture-instructor-review-0001",
      },
      body: JSON.stringify({
        action: "approve",
        displayName: "Synthetic instructor",
        headline: "Synthetic teaching profile for private acceptance only.",
      }),
    }),
    { params: Promise.resolve({ channelId: channels.instructor }) },
  );
  if (approved.status !== 200) throw Error("Fixture review failed " + (await approved.text()));
  const academyId = f.raw
    .prepare("SELECT id FROM channels WHERE slug='firearms-101' AND organization_id='org_tngo'")
    .get().id;
  const courseBrief = {
    academyChannelId: academyId,
    instructorChannelId: channels.instructor,
    title: "Synthetic private teaching",
    shortDescription: "A synthetic private course brief for scoped acceptance.",
    level: "beginner",
    accessModel: "free",
    priceMinor: 0,
    currency: "USD",
  };
  const request = (path, method = "GET", body, headers = {}) =>
    new Request("http://fixture.test" + path, {
      method,
      headers: { origin: "http://fixture.test", "content-type": "application/json", ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  const profilePath = (kind) =>
    "/api/brand-studio/channels/" +
    slugs[kind] +
    "/" +
    (kind === "brand" ? "public" : kind) +
    "-profile";
  async function dispatch(req) {
    const path = new URL(req.url).pathname;
    let key,
      params = {},
      m;
    if (path === "/api/account/community-profile") key = "personal";
    else if (path === "/api/academy-studio/session") key = "academy";
    else if (
      (m = path.match(/^\/api\/brand-studio\/channels\/([^/]+)\/(creator|business)-profile$/))
    ) {
      key = m[2];
      params = { slug: m[1] };
    } else return f.dispatch(req);
    return routes[key]?.[req.method]
      ? routes[key][req.method](req, { params: Promise.resolve(params) })
      : new Response(null, { status: 404 });
  }
  const revoke = (kind = "editor", channelId = null) =>
    f.raw
      .prepare(
        "UPDATE channel_memberships SET status='revoked',version=version+1,revoked_by='owner@fixture.test',revoked_at='2026-10-08T12:00:00Z',revocation_reason='Synthetic acceptance revocation' WHERE account_user_id=? AND status='active' AND (? IS NULL OR channel_id=?)",
      )
      .run("fixture-" + kind, channelId, channelId);
  const workspace = () => deps.getPageTemplateWorkspaces({ ...f.identity });
  const profileDraft = (kind, expectedVersion = 0) => ({
    expectedVersion,
    description: "Synthetic " + kind + " introduction saved through actual handlers.",
    officialContactUrl: "https://example.test/contact",
    recipients:
      kind === "brand" ? [{ id: "sales", label: "Sales", email: "sales@example.test" }] : [],
  });
  return {
    ...f,
    deps,
    channels,
    slugs,
    routes: { ...f.routes, ...routes },
    dispatch,
    request,
    profilePath,
    profileDraft,
    courseBrief,
    revoke,
    workspace,
  };
}
