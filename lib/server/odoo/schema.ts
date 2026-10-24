/**
 * Central Odoo model/field map for Academy.
 * Adding a field or Studio x_ field = edit this map + the mapper only.
 */

export const OdooModels = {
  slideChannel: "slide.channel",
  slideSlide: "slide.slide",
  slideChannelPartner: "slide.channel.partner",
  slideSlidePartner: "slide.slide.partner",
  slideChannelTag: "slide.channel.tag",
  slideChannelTagGroup: "slide.channel.tag.group",
  resPartner: "res.partner",
  resUsers: "res.users",
  resCompany: "res.company",
  productProduct: "product.product",
  productTemplate: "product.template",
  crmLead: "crm.lead",
  crmTeam: "crm.team",
  crmStage: "crm.stage",
  crmTag: "crm.tag",
  saleOrder: "sale.order",
  paymentProvider: "payment.provider",
  paymentTransaction: "payment.transaction",
  paymentMethod: "payment.method",
  irConfigParameter: "ir.config_parameter",
  irModuleModule: "ir.module.module",
  irModelFields: "ir.model.fields",
} as const;

export type OdooModelName = (typeof OdooModels)[keyof typeof OdooModels];

/** Fields we read/write on each model. Keep in sync with fields_get contract tests. */
export const OdooFields = {
  "slide.channel": [
    "id", "name", "description", "description_short", "description_html",
    "enroll", "is_published", "tag_ids", "total_slides", "total_time",
    "product_id", "user_id", "website_url", "website_id", "channel_type",
    "visibility", "prerequisite_channel_ids", "image_1920",
  ],
  "slide.slide": [
    "id", "name", "channel_id", "is_category", "slide_category", "sequence",
    "completion_time", "category_id", "is_published", "is_preview", "tag_ids", "slide_type",
    "x_mux_playback_id", "x_mux_asset_id",
  ],
  "slide.channel.partner": [
    "id", "partner_id", "channel_id", "member_status", "completion", "completed_slides_count",
  ],
  "slide.slide.partner": [
    "id", "partner_id", "slide_id", "channel_id", "completed",
  ],
  "slide.channel.tag": ["id", "name", "group_id", "color"],
  "slide.channel.tag.group": ["id", "name", "tag_ids"],
  "res.partner": ["id", "name", "email", "phone", "company_id", "comment", "type"],
  "product.product": ["id", "name", "list_price", "product_tmpl_id", "default_code"],
  "crm.lead": [
    "id", "name", "contact_name", "email_from", "phone", "description",
    "type", "team_id", "stage_id", "tag_ids", "company_id",
  ],
  "crm.team": ["id", "name", "company_id", "use_opportunities", "use_leads"],
  "crm.stage": ["id", "name", "sequence", "team_ids", "is_won", "fold"],
  "crm.tag": ["id", "name", "color"],
  "sale.order": [
    "id", "name", "state", "amount_total", "partner_id", "company_id",
    "currency_id", "client_order_ref", "website_id",
  ],
  "payment.provider": ["id", "code", "name", "is_published", "active", "company_id"],
  "payment.transaction": [
    "id", "state", "amount", "reference", "provider_id", "payment_method_id",
    "partner_id", "currency_id", "sale_order_ids", "company_id", "provider_reference",
  ],
  "payment.method": ["id", "name", "code", "active"],
} as const;

export type OdooFieldMap = typeof OdooFields;
export type OdooFieldsFor<M extends keyof OdooFieldMap> = OdooFieldMap[M][number];

/** Studio / custom fields Academy relies on. */
export const AcademyCustomFields = {
  slideSlide: {
    muxPlaybackId: "x_mux_playback_id",
    muxAssetId: "x_mux_asset_id",
  },
} as const;

export type OdooMany2one = false | [number, string];

export type OdooSlideChannelRow = {
  id: number;
  name: string;
  description?: string;
  description_short?: string;
  description_html?: string;
  enroll: "public" | "invite" | "payment";
  is_published: boolean;
  tag_ids: number[];
  total_slides: number;
  total_time: number;
  product_id: OdooMany2one;
  user_id: OdooMany2one;
  website_url?: string;
  website_id?: OdooMany2one;
  channel_type?: string;
  visibility?: string;
  prerequisite_channel_ids?: number[];
  image_1920?: string | false;
};

export type OdooSlideSlideRow = {
  id: number;
  name: string;
  channel_id: [number, string];
  is_category: boolean;
  slide_category: string;
  sequence: number;
  completion_time: number;
  category_id?: OdooMany2one;
  is_published: boolean;
  is_preview?: boolean;
  tag_ids?: number[];
  tagNames?: string[];
  slide_type?: string;
  x_mux_playback_id?: string;
  x_mux_asset_id?: string;
};

export type OdooTagRow = { id: number; name: string; group_id: [number, string]; color?: number };
export type OdooPartnerRow = { id: number; name: string; email?: string; phone?: string; company_id: OdooMany2one; comment?: string };
