/** Shared page structure. Access is supplied by server-resolved memberships, never a selected template. */
export const PAGE_TEMPLATE_KINDS = ["brand", "creator", "instructor", "business", "personal"] as const;
export type PageTemplateKind = (typeof PAGE_TEMPLATE_KINDS)[number];
export type PageTemplateSection = { id: string; title: string; description: string; format: "video" | "courses" | "products" | "text" | "private" };
export type PageTemplate = {
  kind: PageTemplateKind; label: string; summary: string; visibility: "reviewed-public" | "private";
  sections: readonly PageTemplateSection[];
};
const templates: readonly PageTemplate[] = [
  { kind: "brand", label: "Brand", summary: "Your official identity, films, product stories and customer experiences.", visibility: "reviewed-public", sections: [
    { id: "featured", title: "Featured & Product videos", description: "Two independent rails for selected films and product stories. Premium supports twelve placements in each.", format: "video" },
    { id: "instructional", title: "Instructional videos", description: "Help your audience understand and use your products.", format: "video" },
    { id: "experiences", title: "User experiences", description: "Share customer stories selected for your channel.", format: "video" },
    { id: "flares", title: "Flares", description: "4:5 photo posts on your brand message board.", format: "text" },
    { id: "about", title: "About & contact", description: "Your story, official links and contact routes.", format: "text" },
  ] },
  { kind: "creator", label: "Creator", summary: "A consistent home for your films, series and creative work.", visibility: "reviewed-public", sections: [
    { id: "featured", title: "Featured films", description: "Introduce your work with a selected film.", format: "video" },
    { id: "series", title: "Films & series", description: "Organise your published work into collections.", format: "video" },
    { id: "flares", title: "Flares", description: "Share approved short films with your audience.", format: "video" },
    { id: "merchandise", title: "Merchandise", description: "Products connected to your creative work.", format: "products" },
    { id: "about", title: "About the creator", description: "Your introduction, interests and public contact links.", format: "text" },
  ] },
  { kind: "instructor", label: "Instructor / Teacher", summary: "Bring your teaching, courses and learning resources together.", visibility: "reviewed-public", sections: [
    { id: "introduction", title: "Meet your instructor", description: "Introduce your subject and teaching experience.", format: "text" },
    { id: "courses", title: "Courses", description: "Published courses with clear outcomes and prerequisites.", format: "courses" },
    { id: "bookings", title: "Workshops & bookings", description: "Confirmed teaching opportunities and booking details.", format: "courses" },
    { id: "resources", title: "Learning resources", description: "Supporting material for your learners.", format: "text" },
    { id: "merchandise", title: "Merchandise", description: "Products that support your teaching.", format: "products" },
  ] },
  { kind: "business", label: "Business", summary: "A shared structure for your business, services and enquiries.", visibility: "reviewed-public", sections: [
    { id: "about", title: "About the business", description: "Introduce what you do and who you help.", format: "text" },
    { id: "services", title: "Products & services", description: "Present your business offering in clear sections.", format: "products" },
    { id: "stories", title: "Business stories", description: "Films and updates about your work.", format: "video" },
    { id: "contact", title: "Contact & enquiries", description: "Give customers a clear way to reach your business.", format: "text" },
  ] },
  { kind: "personal", label: "Personal", summary: "Your private profile, interests, learning and account controls.", visibility: "private", sections: [
    { id: "profile", title: "My profile", description: "Choose your display name and introduction.", format: "private" },
    { id: "interests", title: "My interests", description: "Choose the subjects you want to explore.", format: "private" },
    { id: "learning", title: "My learning", description: "Return to your courses and saved progress.", format: "private" },
    { id: "security", title: "Account & devices", description: "Manage your sign-in and viewing devices.", format: "private" },
  ] },
];
for (const template of templates) {
  template.sections.forEach(Object.freeze);
  Object.freeze(template.sections);
  Object.freeze(template);
}
export const PAGE_TEMPLATES: readonly PageTemplate[] = Object.freeze(templates);
export function pageTemplate(kind: unknown): PageTemplate | null {
  return PAGE_TEMPLATES.find(template => template.kind === kind) ?? null;
}

type Channel = { id: string; slug: string; name: string; channelType: string; role: string };
type Principal = { organizationId: string; isOwner: boolean; channels: readonly Channel[] };
export type TemplateAction = { label: string; href: string; mode: "read" | "edit" | "review" | "enquiry" };
export type TemplateWorkspace = { template: PageTemplate; channels: { id: string; name: string; role: string; actions: TemplateAction[] }[]; actions: TemplateAction[]; note: string };
const validRole = (role: string) => ["owner", "brand_admin", "brand_editor", "brand_viewer"].includes(role);
const canEdit = (role: string) => ["owner", "brand_admin", "brand_editor"].includes(role);
function scopedChannels(principal: Principal | null | undefined) {
  if (!principal || principal.organizationId !== "org_tngo") return [];
  return principal.channels.filter(channel => validRole(channel.role) && channel.id && channel.name && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channel.slug));
}
/** Presentation controls only. Every destination retains its own server authorization. */
export function pageTemplateWorkspaces(access: { brand: Principal | null; academy: Principal | null }): TemplateWorkspace[] {
  const brand = scopedChannels(access.brand), academy = scopedChannels(access.academy);
  return PAGE_TEMPLATES.map(template => {
    const channels = (template.kind === "brand" ? brand.filter(c => c.channelType === "manufacturer")
      : template.kind === "creator" ? brand.filter(c => c.channelType === "creator")
      : template.kind === "business" ? brand.filter(c => c.channelType === "business")
      : template.kind === "instructor" ? academy.filter(c => c.channelType === "instructor" || c.channelType === "platform")
      : []).map(channel => {
      const instructor = template.kind === "instructor";
      const href = instructor ? "/course-studio" : `/channel-studio?channel=${encodeURIComponent(channel.slug)}`;
      const actions: TemplateAction[] = [{ label: instructor ? "Open Course Studio" : "Open Channel Studio", href, mode: "read" }];
      if (canEdit(channel.role)) {
        if (instructor) actions.push({ label: "Start a course outline", href: "/course-studio?template=academy-programme", mode: "edit" });
        else actions.push({ label: "Edit appearance", href: href + "#appearance", mode: "edit" }, { label: "Manage content", href: href + "#content", mode: "edit" });
      }
      return { id: channel.id, name: channel.name, role: channel.role === "owner" ? "Owner" : channel.role.replace("brand_", ""), actions };
    });
    const actions: TemplateAction[] = template.kind === "personal"
      ? [{ label: "Edit my private profile", href: "/account/community", mode: "edit" }, { label: "My learning", href: "/academy/library", mode: "read" }, { label: "Account & devices", href: "/account#account-security-heading", mode: "read" }]
      : channels.length ? []
      : [{ label: template.kind === "instructor" ? "Discuss teaching" : template.kind === "creator" ? "Discuss a creator channel" : "Discuss your business", href: `/enquire?intent=${template.kind === "instructor" ? "teaching" : template.kind === "creator" ? "creator" : "brand"}`, mode: "enquiry" }];
    return { template, channels, actions, note: template.kind === "personal"
      ? "Your profile is private. Your email, learning history and account details are not shown on public pages."
      : template.kind === "business" ? "Prepare your business details, products and service links in Channel Studio. We check your identity and artwork before your public page goes live. Selling is set up separately."
      : template.kind === "instructor" ? "Manage courses in Course Studio. New workshop bookings and merchandise are not open yet."
      : template.kind === "creator" ? "Prepare your profile and submit your work in Channel Studio. We check your identity before your public profile goes live; submitted films stay private until separately released."
      : "We review your channel and its films before they go live. Choosing a page type does not publish anything or change your plan." };
  });
}
