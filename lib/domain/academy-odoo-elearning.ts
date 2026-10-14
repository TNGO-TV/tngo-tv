export type AcademyOdooDecision = "match" | "tngo-authoritative" | "not-on-public-page" | "owner-confirmation";

export type AcademyOdooCheck = {
  field: string;
  odoo: string;
  tngo: string;
  decision: AcademyOdooDecision;
};

/** Read-only comparison of the public Academy course page with Odoo eLearning (website_slides). */
export const academyOdooElearningCheck: readonly AcademyOdooCheck[] = [
  {
    field: "title",
    odoo: "slide.channel name",
    tngo: "published course title",
    decision: "match",
  },
  {
    field: "description",
    odoo: "slide.channel description",
    tngo: "published description and short description",
    decision: "match",
  },
  {
    field: "cover",
    odoo: "slide.channel cover image",
    tngo: "published cover only; the frame stays empty of invented art when no cover is published",
    decision: "match",
  },
  {
    field: "sections",
    odoo: "slide.slide rows with is_category",
    tngo: "published modules sorted by position",
    decision: "match",
  },
  {
    field: "lessons",
    odoo: "slide.slide video, article, and quiz rows",
    tngo: "published lessons sorted by position",
    decision: "match",
  },
  {
    field: "publication",
    odoo: "slide.channel is_published; a published section does not publish the course",
    tngo: "getPublishedAcademyCourse only; a missing course calls notFound",
    decision: "match",
  },
  {
    field: "enrollment",
    odoo: "slide.channel enroll",
    tngo: "Stripe test checkout or a free join on this site",
    decision: "tngo-authoritative",
  },
  {
    field: "progress",
    odoo: "slide.channel.partner completion",
    tngo: "lesson progress stored for the signed-in TNGO account",
    decision: "tngo-authoritative",
  },
  {
    field: "document-slides",
    odoo: "document and infographic slide types",
    tngo: "not rendered as public lessons",
    decision: "not-on-public-page",
  },
  {
    field: "ratings",
    odoo: "course rating and karma",
    tngo: "not rendered",
    decision: "not-on-public-page",
  },
  {
    field: "addresses",
    odoo: "the Odoo website host",
    tngo: "/creators/[slug] and /academy/courses/[slug]; creator.tngo.tv and academy.tngo.tv wait for the owner",
    decision: "owner-confirmation",
  },
];
