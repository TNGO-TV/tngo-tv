export const HOTSPOT_PLACEMENTS = ["shop", "live-shopping", "both"] as const;
export const HOTSPOT_STATUSES = ["draft", "published"] as const;
export const HOTSPOT_MAX_PINS = 24;
export const HOTSPOT_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

export type HotspotPlacement = (typeof HOTSPOT_PLACEMENTS)[number];
export type HotspotPublicPlacement = "shop" | "live-shopping";
export type HotspotStatus = (typeof HOTSPOT_STATUSES)[number];

export type PublicHotspotProduct = {
  id: string;
  slug: string;
  title: string;
  brand: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  stock: number;
  requiresFfl: boolean;
  image: string | null;
  href: string;
};

export type PublicHotspotPin = {
  id: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
  sortOrder: number;
  product: PublicHotspotProduct;
};

export type PublicHotspotScene = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  image: string;
  imageAlt: string;
  placement: HotspotPlacement;
  sortOrder: number;
  pins: PublicHotspotPin[];
};

export type StudioHotspotPin = {
  id: string;
  sceneId: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
  sortOrder: number;
  createdAt: string;
};

export type StudioHotspotScene = {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  imageKey: string | null;
  image: string | null;
  imageAlt: string;
  placement: HotspotPlacement;
  status: HotspotStatus;
  sortOrder: number;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
  pins: StudioHotspotPin[];
};

export type StudioHotspotCatalogProduct = {
  id: string;
  slug: string;
  title: string;
  brand: string;
  priceMinor: number;
  compareAtMinor: number | null;
  currency: string;
  stock: number;
  requiresFfl: boolean;
  image: string | null;
};

export type StudioHotspotDesk = {
  scenes: StudioHotspotScene[];
  catalogue: StudioHotspotCatalogProduct[];
};

export type ValidatedHotspotPin = {
  id?: string;
  productId: string;
  xPct: number;
  yPct: number;
  label: string;
  sortOrder: number;
};

export type ValidatedHotspotScene = {
  slug: string;
  title: string;
  subtitle: string;
  imageAlt: string;
  placement: HotspotPlacement;
  status: HotspotStatus;
  sortOrder: number;
};

export type ValidatedHotspotScenePatch = Partial<ValidatedHotspotScene>;

export function isHotspotPlacement(value: unknown): value is HotspotPlacement {
  return typeof value === "string" && (HOTSPOT_PLACEMENTS as readonly string[]).includes(value);
}

export function isHotspotPublicPlacement(value: unknown): value is HotspotPublicPlacement {
  return value === "shop" || value === "live-shopping";
}

export function isHotspotStatus(value: unknown): value is HotspotStatus {
  return typeof value === "string" && (HOTSPOT_STATUSES as readonly string[]).includes(value);
}

/** Clamps a percentage coordinate to [0, 100] rounded to one decimal place. */
export function clampCoordinate(value: number): number {
  if (!Number.isFinite(value)) return 50;
  const clamped = Math.min(100, Math.max(0, value));
  return Math.round(clamped * 10) / 10;
}

/** Converts a build scene title into a clean URL-safe slug. */
export function slugifyHotspotTitle(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");
  return slug.length >= 2 ? slug : "build-scene";
}

function asRecord(input: unknown): Record<string, unknown> | null {
  return typeof input === "object" && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : null;
}

function parseInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** Validates a single hotspot pin payload before persistence. */
export function validateHotspotPin(
  input: unknown,
  fallbackSortOrder = 0,
): { ok: true; pin: ValidatedHotspotPin } | { ok: false; error: string } {
  const record = asRecord(input);
  if (!record) return { ok: false, error: "Each pin must be an object." };

  const productId = typeof record.productId === "string" ? record.productId.trim() : "";
  if (productId.length < 1 || productId.length > 120) {
    return { ok: false, error: "Choose a store product for every pin." };
  }

  const rawX = typeof record.xPct === "number" ? record.xPct : Number(record.xPct);
  const rawY = typeof record.yPct === "number" ? record.yPct : Number(record.yPct);
  if (!Number.isFinite(rawX) || rawX < 0 || rawX > 100) {
    return { ok: false, error: "Pin X position must be between 0 and 100." };
  }
  if (!Number.isFinite(rawY) || rawY < 0 || rawY > 100) {
    return { ok: false, error: "Pin Y position must be between 0 and 100." };
  }

  const label = typeof record.label === "string" ? record.label.trim() : "";
  if (label.length > 80) {
    return { ok: false, error: "Pin labels must be 80 characters or fewer." };
  }

  let sortOrder = fallbackSortOrder;
  if (record.sortOrder !== undefined) {
    const parsed = parseInteger(record.sortOrder);
    if (parsed === null || parsed < 0 || parsed > 9999) {
      return { ok: false, error: "Pin order must be a whole number from 0 to 9999." };
    }
    sortOrder = parsed;
  }

  const id = typeof record.id === "string" && record.id.trim() ? record.id.trim() : undefined;
  if (id && id.length > 120) {
    return { ok: false, error: "Pin ID is too long." };
  }

  return {
    ok: true,
    pin: {
      ...(id ? { id } : {}),
      productId,
      xPct: clampCoordinate(rawX),
      yPct: clampCoordinate(rawY),
      label,
      sortOrder,
    },
  };
}

/** Validates a build scene payload for creation or partial update. */
export function validateHotspotScene(
  input: unknown,
  options: { partial: true },
): { ok: true; scene: ValidatedHotspotScenePatch } | { ok: false; error: string };
export function validateHotspotScene(
  input: unknown,
  options?: { partial?: false },
): { ok: true; scene: ValidatedHotspotScene } | { ok: false; error: string };
export function validateHotspotScene(
  input: unknown,
  options: { partial?: boolean } = {},
):
  | { ok: true; scene: ValidatedHotspotScene | ValidatedHotspotScenePatch }
  | { ok: false; error: string } {
  const record = asRecord(input);
  if (!record) return { ok: false, error: "Send a JSON object for the build scene." };

  const partial = Boolean(options.partial);
  const patch: ValidatedHotspotScenePatch = {};

  if (!partial || record.title !== undefined) {
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (title.length < 2 || title.length > 120) {
      return { ok: false, error: "Scene title must be between 2 and 120 characters." };
    }
    patch.title = title;
  }

  if (!partial || record.subtitle !== undefined) {
    if (record.subtitle !== undefined && typeof record.subtitle !== "string") {
      return { ok: false, error: "Scene subtitle must be text." };
    }
    const subtitle = typeof record.subtitle === "string" ? record.subtitle.trim() : "";
    if (subtitle.length > 280) {
      return { ok: false, error: "Scene subtitle must be 280 characters or fewer." };
    }
    patch.subtitle = subtitle;
  }

  if (record.slug !== undefined) {
    if (typeof record.slug !== "string") {
      return { ok: false, error: "Scene slug must be text." };
    }
    const trimmed = record.slug.trim().toLowerCase();
    if (trimmed.length > 0) {
      if (
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed) ||
        trimmed.length < 2 ||
        trimmed.length > 80
      ) {
        return {
          ok: false,
          error: "Scene slug must be 2 to 80 lowercase letters, numbers or hyphens.",
        };
      }
      patch.slug = trimmed;
    } else if (!partial && patch.title) {
      patch.slug = slugifyHotspotTitle(patch.title);
    }
  } else if (!partial && patch.title) {
    patch.slug = slugifyHotspotTitle(patch.title);
  }

  if (!partial || record.imageAlt !== undefined) {
    if (record.imageAlt !== undefined && typeof record.imageAlt !== "string") {
      return { ok: false, error: "Image description must be text." };
    }
    const imageAlt = typeof record.imageAlt === "string" ? record.imageAlt.trim() : "";
    if (imageAlt.length > 200) {
      return { ok: false, error: "Image description must be 200 characters or fewer." };
    }
    patch.imageAlt = imageAlt;
  }

  if (!partial || record.placement !== undefined) {
    const placement = record.placement ?? "both";
    if (!isHotspotPlacement(placement)) {
      return { ok: false, error: "Placement must be shop, live-shopping or both." };
    }
    patch.placement = placement;
  }

  if (!partial || record.status !== undefined) {
    const status = record.status ?? "draft";
    if (!isHotspotStatus(status)) {
      return { ok: false, error: "Status must be draft or published." };
    }
    patch.status = status;
  }

  if (!partial || record.sortOrder !== undefined) {
    if (record.sortOrder === undefined) {
      patch.sortOrder = 0;
    } else {
      const sortOrder = parseInteger(record.sortOrder);
      if (sortOrder === null || sortOrder < -9999 || sortOrder > 9999) {
        return { ok: false, error: "Sort order must be a whole number." };
      }
      patch.sortOrder = sortOrder;
    }
  }

  return { ok: true, scene: patch };
}
