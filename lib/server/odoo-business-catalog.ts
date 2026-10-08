/** Private, metadata-only Odoo book catalogue. This module has no tenant transport. */
export const ODOO_BUSINESS_CATALOG_KEY = 'integrations/odoo/business/catalog-state.json';
export const ODOO_BUSINESS_CATALOG_MAX_BYTES = 256 * 1024;
export const ODOO_BUSINESS_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_ROWS = 1000;
type Bucket = Pick<R2Bucket, 'get' | 'put'>;
type Scope = { organizationId: 'org_tngo'; companyId: 1; websiteId: 1 };
export type OdooBookProduct = {
  productId: number; templateId: number; companyId: 1; websiteId: 1;
  kind: 'physical_book' | 'digital_book' | 'creator_merchandise' | 'instructor_merchandise'; title: string;
  /** Required for merchandise and supplied by the trusted Odoo mapping exporter. */
  channelId?: string;
  /** Canonical UTC Odoo write_date, supplied by the trusted source exporter. */
  sourceRevision: string; active: boolean; websitePublished: boolean;
  price: { status: 'available'; amountMinor: number; currency: 'USD' } | { status: 'unavailable' };
  availability: 'available' | 'unavailable' | 'unknown';
};
export type OdooBookMapping = Scope & {
  storefrontKey: string; productId: number; productRevision: string;
};
type SyncFailure = 'SOURCE_UNAVAILABLE' | 'ACCESS_DENIED' | 'INVALID_SOURCE' | 'TIMEOUT';
export type OdooBusinessCatalogEnvelope = Scope & {
  schemaVersion: 1; sequence: number;
  catalog: { source: 'odoo_native'; updatedAt: string; products: OdooBookProduct[] } | null;
  mappings: OdooBookMapping[];
  lastSync: { at: string; ok: true; code: 'SYNCED'; productCount: number }
    | { at: string; ok: false; code: SyncFailure } | null;
};
type CatalogStatus = 'ready' | 'missing' | 'unavailable' | 'invalid' | 'stale' | 'refresh_failed';
export type OdooBookStatus = CatalogStatus | 'unmapped' | 'stale_mapping' | 'unavailable_product'
  | 'price_unavailable' | 'availability_unknown';
export type OdooBookResult = {
  storefrontKey: string; status: OdooBookStatus; product: OdooBookProduct | null;
};
export type OdooBookCatalog = {
  status: CatalogStatus; sequence: number | null; updatedAt: string | null;
  productCount: number | null; mappingCount: number | null; items: OdooBookResult[];
};
type ReadOptions = { now?: number; maxAgeMs?: number };

export class OdooBusinessCatalogError extends Error {
  constructor(readonly code: 'SERVER_ONLY' | 'INVALID_SNAPSHOT' | 'PAYLOAD_TOO_LARGE'
    | 'INVALID_STORED_SNAPSHOT' | 'STORAGE_UNAVAILABLE' | 'INVALID_ARGUMENT') {
    super(code); this.name = 'OdooBusinessCatalogError';
  }
}
function fail(code: OdooBusinessCatalogError['code'] = 'INVALID_SNAPSHOT'): never {
  throw new OdooBusinessCatalogError(code);
}
function serverOnly() { if (typeof window !== 'undefined') fail('SERVER_ONLY'); }
function record(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || keys.some(key => !Object.hasOwn(value, key))
    || Reflect.ownKeys(value).some(key => typeof key !== 'string' || !keys.includes(key))) fail();
  return value as Record<string, unknown>;
}
function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) fail();
  return value;
}
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value || value !== value.trim() || value.length > max
    || /[\u0000-\u001f\u007f]/.test(value)) fail();
  return value;
}
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) fail();
  return value;
}
function scope(row: Record<string, unknown>) {
  if (row.organizationId !== 'org_tngo' || row.companyId !== 1 || row.websiteId !== 1) fail();
  return { organizationId: 'org_tngo', companyId: 1, websiteId: 1 } as const;
}
function rows(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > MAX_ROWS) fail();
  return value;
}
function product(value: unknown): OdooBookProduct {
  const merchandise = Boolean(value && typeof value === 'object' && 'kind' in value
    && ['creator_merchandise', 'instructor_merchandise'].includes(String(value.kind)));
  const row = record(value, ['productId', 'templateId', 'companyId', 'websiteId', 'kind', 'title',
    'sourceRevision', 'active', 'websitePublished', 'price', 'availability', ...(merchandise ? ['channelId'] : [])]);
  if (row.companyId !== 1 || row.websiteId !== 1 || !['physical_book', 'digital_book', 'creator_merchandise', 'instructor_merchandise'].includes(String(row.kind))
    || typeof row.kind !== 'string' || typeof row.active !== 'boolean' || typeof row.websitePublished !== 'boolean'
    || typeof row.availability !== 'string' || !['available', 'unavailable', 'unknown'].includes(row.availability)) fail();
  let price: OdooBookProduct['price'];
  const rawPrice = record(row.price, row.price && typeof row.price === 'object' && 'status' in row.price
    && row.price.status === 'available' ? ['status', 'amountMinor', 'currency'] : ['status']);
  if (rawPrice.status === 'available') {
    if (rawPrice.currency !== 'USD' || typeof rawPrice.amountMinor !== 'number'
      || !Number.isSafeInteger(rawPrice.amountMinor) || rawPrice.amountMinor < 0) fail();
    price = { status: 'available', amountMinor: rawPrice.amountMinor, currency: 'USD' };
  } else {
    if (rawPrice.status !== 'unavailable') fail();
    price = { status: 'unavailable' };
  }
  if (merchandise && (typeof row.channelId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(row.channelId))) fail();
  return { ...(merchandise ? { channelId: row.channelId as string } : {}), productId: positive(row.productId), templateId: positive(row.templateId), companyId: 1, websiteId: 1,
    kind: row.kind as OdooBookProduct['kind'], title: text(row.title, 500), sourceRevision: timestamp(row.sourceRevision),
    active: row.active, websitePublished: row.websitePublished, price, availability: row.availability as OdooBookProduct['availability'] };
}

/** No extra fields, credentials, delivery URLs, floating prices or inferred book kinds. */
export function validateOdooBusinessCatalogEnvelope(input: unknown): OdooBusinessCatalogEnvelope {
  serverOnly();
  const value = record(input, ['schemaVersion', 'sequence', 'organizationId', 'companyId', 'websiteId', 'catalog', 'mappings', 'lastSync']);
  if (value.schemaVersion !== 1) fail();
  const validatedScope = scope(value);
  const sequence = positive(value.sequence);
  let catalog: OdooBusinessCatalogEnvelope['catalog'] = null;
  if (value.catalog !== null) {
    const raw = record(value.catalog, ['source', 'updatedAt', 'products']);
    if (raw.source !== 'odoo_native') fail();
    const updatedAt = timestamp(raw.updatedAt);
    const products = rows(raw.products).map(product).sort((a, b) => a.productId - b.productId);
    if (new Set(products.map(item => item.productId)).size !== products.length
      || products.some(item => item.sourceRevision > updatedAt)) fail();
    catalog = { source: 'odoo_native', updatedAt, products };
  }
  const mappings: OdooBookMapping[] = rows(value.mappings).map(inputMapping => {
    const row = record(inputMapping, ['storefrontKey', 'productId', 'productRevision', 'organizationId', 'companyId', 'websiteId']);
    const storefrontKey = text(row.storefrontKey, 128);
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(storefrontKey)) fail();
    return { ...scope(row), storefrontKey, productId: positive(row.productId), productRevision: timestamp(row.productRevision) };
  }).sort((a, b) => a.storefrontKey < b.storefrontKey ? -1 : a.storefrontKey > b.storefrontKey ? 1 : 0);
  if (new Set(mappings.map(item => item.storefrontKey)).size !== mappings.length
    || new Set(mappings.map(item => item.productId)).size !== mappings.length) fail();
  let lastSync: OdooBusinessCatalogEnvelope['lastSync'] = null;
  if (value.lastSync !== null) {
    const raw = record(value.lastSync, value.lastSync && typeof value.lastSync === 'object'
      && 'ok' in value.lastSync && value.lastSync.ok === true ? ['at', 'ok', 'code', 'productCount'] : ['at', 'ok', 'code']);
    const at = timestamp(raw.at);
    if (raw.ok === true) {
      if (!catalog || raw.code !== 'SYNCED' || at !== catalog.updatedAt || raw.productCount !== catalog.products.length) fail();
      lastSync = { at, ok: true, code: 'SYNCED', productCount: catalog.products.length };
    } else {
      if (raw.ok !== false || typeof raw.code !== 'string'
        || !['SOURCE_UNAVAILABLE', 'ACCESS_DENIED', 'INVALID_SOURCE', 'TIMEOUT'].includes(raw.code)
        || (catalog && at < catalog.updatedAt)) fail();
      lastSync = { at, ok: false, code: raw.code as SyncFailure };
    }
  } else if (catalog) fail();
  const result: OdooBusinessCatalogEnvelope = { schemaVersion: 1, sequence, ...validatedScope, catalog, mappings, lastSync };
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > ODOO_BUSINESS_CATALOG_MAX_BYTES) fail('PAYLOAD_TOO_LARGE');
  return result;
}

export async function readOdooBusinessCatalogSnapshot(bucket: Bucket) {
  serverOnly();
  try {
    const object = await bucket.get(ODOO_BUSINESS_CATALOG_KEY);
    if (!object) return null;
    if (!Number.isSafeInteger(object.size) || object.size < 1 || object.size > ODOO_BUSINESS_CATALOG_MAX_BYTES
      || !object.etag || !Number.isFinite(object.uploaded.getTime())) fail('INVALID_STORED_SNAPSHOT');
    let envelope: OdooBusinessCatalogEnvelope;
    try { envelope = validateOdooBusinessCatalogEnvelope(await object.json()); }
    catch { fail('INVALID_STORED_SNAPSHOT'); }
    return { envelope, etag: object.etag, receivedAt: object.uploaded.toISOString() };
  } catch (error) {
    if (error instanceof OdooBusinessCatalogError) throw error;
    fail('STORAGE_UNAVAILABLE');
  }
}

export async function storeOdooBusinessCatalogSnapshot(bucket: Bucket, input: unknown) {
  serverOnly();
  const incoming = validateOdooBusinessCatalogEnvelope(input);
  const encoded = JSON.stringify(incoming);
  const current = await readOdooBusinessCatalogSnapshot(bucket);
  if (current) {
    const previous = current.envelope;
    if (incoming.sequence < previous.sequence) return { ok: false as const, code: 'STALE_SEQUENCE' as const };
    if (incoming.sequence === previous.sequence) return JSON.stringify(previous) === encoded
      ? { ok: true as const, code: 'REPLAYED' as const, sequence: incoming.sequence }
      : { ok: false as const, code: 'SEQUENCE_CONFLICT' as const };
    if ((previous.catalog && (!incoming.catalog || incoming.catalog.updatedAt < previous.catalog.updatedAt))
      || (previous.lastSync && (!incoming.lastSync || incoming.lastSync.at < previous.lastSync.at))) {
      return { ok: false as const, code: 'STALE_SNAPSHOT' as const };
    }
    if (previous.catalog && incoming.catalog) {
      if (incoming.catalog.updatedAt === previous.catalog.updatedAt
        && JSON.stringify(incoming.catalog) !== JSON.stringify(previous.catalog)) {
        return { ok: false as const, code: 'SOURCE_REVISION_CONFLICT' as const };
      }
      const before = new Map(previous.catalog.products.map(item => [item.productId, item]));
      for (const next of incoming.catalog.products) {
        const prior = before.get(next.productId);
        if (prior && next.sourceRevision < prior.sourceRevision) return { ok: false as const, code: 'STALE_PRODUCT_REVISION' as const };
        if (prior && next.sourceRevision === prior.sourceRevision && JSON.stringify(next) !== JSON.stringify(prior)) {
          return { ok: false as const, code: 'SOURCE_REVISION_CONFLICT' as const };
        }
      }
    }
  }
  try {
    const stored = await bucket.put(ODOO_BUSINESS_CATALOG_KEY, encoded, {
      onlyIf: current ? { etagMatches: current.etag } : new Headers({ 'if-none-match': '*' }),
      httpMetadata: { contentType: 'application/json', cacheControl: 'private, no-store' },
    });
    return stored ? { ok: true as const, code: 'STORED' as const, sequence: incoming.sequence }
      : { ok: false as const, code: 'WRITE_CONFLICT' as const };
  } catch { fail('STORAGE_UNAVAILABLE'); }
}

function join(mapping: OdooBookMapping, products: Map<number, OdooBookProduct>): OdooBookResult {
  const item = products.get(mapping.productId);
  const status: OdooBookStatus = !item || item.sourceRevision !== mapping.productRevision ? 'stale_mapping'
    : !item.active || !item.websitePublished || item.availability === 'unavailable' ? 'unavailable_product'
      : item.price.status === 'unavailable' ? 'price_unavailable'
        : item.availability === 'unknown' ? 'availability_unknown' : 'ready';
  return { storefrontKey: mapping.storefrontKey, status, product: status === 'ready' && item ? item : null };
}

/** The internal selector runs before joining mappings, including unavailable products. */
async function getOdooProductCatalog(bucket: Bucket, options: ReadOptions,
  select: { include: (product: OdooBookProduct) => boolean; allowMissingMappings: boolean }): Promise<OdooBookCatalog> {
  serverOnly();
  if (!options || typeof options !== 'object' || Array.isArray(options)
    || Reflect.ownKeys(options).some(key => !['now', 'maxAgeMs'].includes(String(key)))) fail('INVALID_ARGUMENT');
  const { now = Date.now(), maxAgeMs = ODOO_BUSINESS_CATALOG_MAX_AGE_MS } = options;
  if (!Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(maxAgeMs) || maxAgeMs < 1
    || maxAgeMs > 30 * ODOO_BUSINESS_CATALOG_MAX_AGE_MS) fail('INVALID_ARGUMENT');
  const withheld = (status: CatalogStatus, sequence: number | null = null, updatedAt: string | null = null): OdooBookCatalog =>
    ({ status, sequence, updatedAt, productCount: null, mappingCount: null, items: [] });
  let snapshot: Awaited<ReturnType<typeof readOdooBusinessCatalogSnapshot>>;
  try { snapshot = await readOdooBusinessCatalogSnapshot(bucket); }
  catch (error) {
    return withheld(error instanceof OdooBusinessCatalogError && error.code === 'INVALID_STORED_SNAPSHOT' ? 'invalid' : 'unavailable');
  }
  if (!snapshot) return withheld('missing');
  const { catalog, lastSync, sequence, mappings } = snapshot.envelope;
  if (lastSync?.ok === false) return withheld('refresh_failed', sequence, catalog?.updatedAt ?? null);
  if (!catalog) return withheld('missing', sequence);
  const age = now - Date.parse(catalog.updatedAt);
  if (age < 0 || age > maxAgeMs) return withheld('stale', sequence, catalog.updatedAt);
  const allProducts = new Map(catalog.products.map(item => [item.productId, item]));
  const products = new Map(catalog.products.filter(select.include).map(item => [item.productId, item]));
  const selectedMappings = mappings.filter(mapping => {
    const product = allProducts.get(mapping.productId);
    return product ? select.include(product) : select.allowMissingMappings;
  });
  return { status: 'ready', sequence, updatedAt: catalog.updatedAt, productCount: products.size,
    mappingCount: selectedMappings.length, items: selectedMappings.map(mapping => join(mapping, products)) };
}

export async function getOdooBookCatalog(bucket: Bucket, options: ReadOptions = {}): Promise<OdooBookCatalog> {
  return getOdooProductCatalog(bucket, options, {
    include: product => ['physical_book', 'digital_book'].includes(product.kind), allowMissingMappings: true,
  });
}

/** Caller supplies the server-authorized channel, never a client-selected company. */
export async function getOdooMerchandiseCatalog(bucket: Bucket, channelId: string, options: ReadOptions = {}): Promise<OdooBookCatalog> {
  serverOnly();
  if (typeof channelId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/.test(channelId)) fail('INVALID_ARGUMENT');
  return getOdooProductCatalog(bucket, options, {
    include: product => product.channelId === channelId
      && ['creator_merchandise', 'instructor_merchandise'].includes(product.kind), allowMissingMappings: false,
  });
}

export async function getOdooBookByStorefrontKey(bucket: Bucket, storefrontKey: string, options: ReadOptions = {}): Promise<OdooBookResult> {
  serverOnly();
  if (typeof storefrontKey !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,127}$/.test(storefrontKey)) fail('INVALID_ARGUMENT');
  const catalog = await getOdooBookCatalog(bucket, options);
  return catalog.status !== 'ready' ? { storefrontKey, status: catalog.status, product: null }
    : catalog.items.find(item => item.storefrontKey === storefrontKey) ?? { storefrontKey, status: 'unmapped', product: null };
}
