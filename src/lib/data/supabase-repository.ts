import "server-only";
/**
 * Supabase (PostgreSQL + RLS) deposu. Kullanıcının oturumuyla çalışır; tüm
 * sorgular RLS politikalarına tabidir. Satır eşlemeleri snake_case ↔ camelCase.
 *
 * DURUM: Şema PGlite testleriyle doğrulandı; bu sınıf canlı bir Supabase
 * projesine karşı henüz test edilmedi (proje bilgileri sağlanmadı).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_BRAND_SETTINGS, DEFAULT_FEE_SCHEDULE } from "@/lib/domain/defaults";
import { defaultBrandFor, defaultCatalogFor, type BusinessType } from "@/lib/domain/shops";
import type {
  ActivityLog,
  ArtworkAsset,
  BrandSettings,
  Collection,
  DailyShopMetric,
  FeeSchedule,
  Material,
  Order,
  Product,
  ProductSize,
  ProductVariant,
} from "@/lib/domain/types";
import { DUPLICATE_MESSAGE, ENTITIES, entityToRow, rowToEntity, toSnake, type EntityName, type EntityPatch, type EntityWhere, type NewEntity } from "./entities";
import type { ProductCreate, ProductFilter, ProductUpdate, Repository } from "./repository";

type Row = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- satırlar to*() eşleyicilerinde tiplenir
function check<T = any>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new Error(`Veritabanı hatası: ${res.error.message}`);
  return res.data as T;
}

const toProduct = (r: Row): Product => ({
  id: r.id as string,
  sku: r.sku as string,
  name: r.name as string,
  collectionId: (r.collection_id as string) ?? null,
  productType: r.product_type as Product["productType"],
  designVersion: r.current_design_version as number,
  status: r.status as Product["status"],
  repeatWidthIn: num(r.repeat_width_in),
  repeatHeightIn: num(r.repeat_height_in),
  repeatType: (r.repeat_type as Product["repeatType"]) ?? null,
  primaryKeyword: (r.primary_keyword as string) ?? null,
  targetRoom: (r.target_room as string) ?? null,
  designStyle: (r.design_style as string) ?? null,
  targetMarket: r.target_market as string,
  processingTimeDays: num(r.processing_time_days),
  productionLocation: (r.production_location as string) ?? null,
  etsyListingId: (r.etsy_listing_id as string) ?? null,
  opportunityScore: num(r.opportunity_score),
  dataConfidence: num(r.data_confidence),
  qcStatus: r.qc_status as Product["qcStatus"],
  notes: (r.notes as string) ?? null,
  origin: r.origin as Product["origin"],
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
});

const fromProduct = (p: Partial<Product>): Row => {
  const map: Record<string, string> = {
    name: "name",
    collectionId: "collection_id",
    productType: "product_type",
    designVersion: "current_design_version",
    status: "status",
    repeatWidthIn: "repeat_width_in",
    repeatHeightIn: "repeat_height_in",
    repeatType: "repeat_type",
    primaryKeyword: "primary_keyword",
    targetRoom: "target_room",
    designStyle: "design_style",
    targetMarket: "target_market",
    processingTimeDays: "processing_time_days",
    productionLocation: "production_location",
    etsyListingId: "etsy_listing_id",
    opportunityScore: "opportunity_score",
    dataConfidence: "data_confidence",
    qcStatus: "qc_status",
    notes: "notes",
    origin: "origin",
  };
  const out: Row = {};
  for (const [k, v] of Object.entries(p)) if (map[k] && v !== undefined) out[map[k]] = v;
  return out;
};

const toMaterial = (r: Row): Material => ({
  id: r.id as string,
  name: r.name as string,
  supplierMaterialId: (r.supplier_material_id as string) ?? null,
  description: (r.description as string) ?? null,
  verification: r.verification as Material["verification"],
  claims: (r.claims as Material["claims"]) ?? [],
  active: r.active as boolean,
});

const toSize = (r: Row): ProductSize => ({
  id: r.id as string,
  kind: r.kind as ProductSize["kind"],
  label: r.label as string,
  widthIn: Number(r.width_in),
  heightIn: num(r.height_in),
  verification: r.verification as ProductSize["verification"],
  source: (r.source as string) ?? null,
  active: r.active as boolean,
});

const toVariant = (r: Row): ProductVariant => ({
  id: r.id as string,
  productId: r.product_id as string,
  materialId: r.material_id as string,
  sizeId: r.size_id as string,
  productionCost: num(r.production_cost),
  shippingCost: num(r.shipping_cost),
  price: num(r.price),
  currency: r.currency as string,
  costVerifiedAt: (r.cost_verified_at as string) ?? null,
  costSource: (r.cost_source as string) ?? null,
  active: r.active as boolean,
});

const toFee = (r: Row): FeeSchedule => ({
  id: r.id as string,
  name: r.name as string,
  shopCountry: r.shop_country as string,
  listingFee: Number(r.listing_fee),
  transactionFeePct: Number(r.transaction_fee_pct),
  paymentProcessingPct: Number(r.payment_processing_pct),
  paymentProcessingFixed: Number(r.payment_processing_fixed),
  regulatoryFeePct: Number(r.regulatory_fee_pct),
  currencyConversionPct: Number(r.currency_conversion_pct),
  offsiteAdsPct: Number(r.offsite_ads_pct),
  offsiteAdsCap: r.offsite_ads_cap === null || r.offsite_ads_cap === undefined ? null : Number(r.offsite_ads_cap),
  processingIncludesSalesTax: Boolean(r.processing_includes_sales_tax),
  refundReservePct: Number(r.refund_reserve_pct),
  currency: r.currency as string,
  verification: r.verification as FeeSchedule["verification"],
  source: (r.source as string) ?? null,
  verifiedAt: (r.verified_at as string) ?? null,
});

const toArtwork = (r: Row): ArtworkAsset => ({
  id: r.id as string,
  productId: r.product_id as string,
  designVersion: r.design_version as number,
  stage: r.stage as ArtworkAsset["stage"],
  fileName: r.file_name as string,
  storagePath: r.storage_path as string,
  mimeType: r.mime_type as string,
  bytes: Number(r.bytes),
  sha256: r.sha256 as string,
  widthPx: num(r.width_px),
  heightPx: num(r.height_px),
  parentAssetId: (r.parent_asset_id as string) ?? null,
  createdAt: r.created_at as string,
});

const toOrder = (r: Row): Order => ({
  id: r.id as string,
  externalOrderId: (r.external_order_id as string) ?? null,
  orderedAt: r.ordered_at as string,
  isSample: r.is_sample as boolean,
  grossRevenue: Number(r.gross_revenue),
  netRevenue: num(r.net_revenue),
  contributionProfit: num(r.contribution_profit),
  currency: r.currency as string,
  origin: r.origin as Order["origin"],
});

export class SupabaseRepository implements Repository {
  readonly mode = "supabase" as const;
  constructor(
    private sb: SupabaseClient,
    private ws: string,
    private userId: string,
  ) {}

  get workspaceId() {
    return this.ws;
  }

  /** Workspace'in varsayılan ayarlarını ilk kullanımda oluşturur (idempotent). */
  async ensureDefaults(businessType: BusinessType = "WALLPAPER_POD", shopName?: string) {
    const existing = check(await this.sb.from("brand_settings").select("workspace_id").eq("workspace_id", this.ws).maybeSingle());
    if (existing) return;
    const catalog = defaultCatalogFor(businessType);
    check(await this.sb.from("brand_settings").insert({ workspace_id: this.ws, settings: { ...defaultBrandFor(businessType, shopName), updatedAt: new Date().toISOString() } }));
    check(
      await this.sb
        .from("materials")
        .insert(catalog.materials.map((m) => ({ workspace_id: this.ws, name: m.name, description: m.description, verification: m.verification, claims: m.claims }))),
    );
    check(await this.sb.from("collections").insert(catalog.collections.map((name) => ({ workspace_id: this.ws, name, family: name.split(" ")[0] }))));
    check(
      await this.sb.from("product_sizes").insert(
        catalog.sizes.map((s) => ({ workspace_id: this.ws, kind: s.kind, label: s.label, width_in: s.widthIn, height_in: s.heightIn, verification: s.verification, source: s.source })),
      ),
    );
    const f = DEFAULT_FEE_SCHEDULE;
    check(
      await this.sb.from("fee_schedules").insert({
        workspace_id: this.ws,
        name: f.name,
        shop_country: f.shopCountry,
        listing_fee: f.listingFee,
        transaction_fee_pct: f.transactionFeePct,
        payment_processing_pct: f.paymentProcessingPct,
        payment_processing_fixed: f.paymentProcessingFixed,
        regulatory_fee_pct: f.regulatoryFeePct,
        currency_conversion_pct: f.currencyConversionPct,
        offsite_ads_pct: f.offsiteAdsPct,
        offsite_ads_cap: f.offsiteAdsCap,
        processing_includes_sales_tax: f.processingIncludesSalesTax,
        refund_reserve_pct: f.refundReservePct,
        currency: f.currency,
        verification: f.verification,
        source: f.source,
        verified_at: f.verifiedAt,
      }),
    );
  }

  async getBrandSettings() {
    const r = check(await this.sb.from("brand_settings").select("settings").eq("workspace_id", this.ws).maybeSingle());
    return (r?.settings as BrandSettings) ?? DEFAULT_BRAND_SETTINGS;
  }
  async updateBrandSettings(s: BrandSettings) {
    const settings = { ...s, updatedAt: new Date().toISOString() };
    check(await this.sb.from("brand_settings").upsert({ workspace_id: this.ws, settings, updated_by: this.userId }));
    return settings;
  }

  async listCollections() {
    const rows = check(await this.sb.from("collections").select("*").eq("workspace_id", this.ws).order("name"));
    return (rows as Row[]).map((r) => ({ id: r.id as string, name: r.name as string, family: (r.family as string) ?? null, description: (r.description as string) ?? null, createdAt: r.created_at as string }));
  }
  async createCollection(c: Pick<Collection, "name" | "family" | "description">) {
    const r = check(await this.sb.from("collections").insert({ workspace_id: this.ws, ...c }).select().single()) as Row;
    return { id: r.id as string, name: r.name as string, family: (r.family as string) ?? null, description: (r.description as string) ?? null, createdAt: r.created_at as string };
  }

  async listProducts(filter: ProductFilter = {}) {
    let q = this.sb.from("products").select("*").eq("workspace_id", this.ws);
    if (!filter.includeDemo) q = q.neq("origin", "DEMO");
    if (filter.status) q = q.eq("status", filter.status);
    if (filter.productType) q = q.eq("product_type", filter.productType);
    if (filter.collectionId) q = q.eq("collection_id", filter.collectionId);
    if (filter.search) {
      const s = filter.search.replace(/[%,()]/g, " ");
      q = q.or(`name.ilike.%${s}%,sku.ilike.%${s}%,primary_keyword.ilike.%${s}%,design_style.ilike.%${s}%`);
    }
    const sort = filter.sort ?? "updated";
    q =
      sort === "name"
        ? q.order("name")
        : sort === "sku"
          ? q.order("sku")
          : sort === "score"
            ? q.order("opportunity_score", { ascending: false, nullsFirst: false })
            : q.order("updated_at", { ascending: false });
    return (check(await q) as Row[]).map(toProduct);
  }
  async getProduct(id: string) {
    const r = check(await this.sb.from("products").select("*").eq("id", id).maybeSingle());
    return r ? toProduct(r as Row) : null;
  }
  async createProduct(p: ProductCreate) {
    const sku = check(await this.sb.rpc("next_product_sku", { ws: this.ws })) as string;
    const r = check(await this.sb.from("products").insert({ ...fromProduct(p), workspace_id: this.ws, sku }).select().single());
    return toProduct(r as Row);
  }
  async updateProduct(id: string, patch: ProductUpdate) {
    const r = check(await this.sb.from("products").update(fromProduct(patch)).eq("id", id).select().single());
    return toProduct(r as Row);
  }

  async listMaterials() {
    return (check(await this.sb.from("materials").select("*").eq("workspace_id", this.ws).order("name")) as Row[]).map(toMaterial);
  }
  async saveMaterial(m: Omit<Material, "id"> & { id?: string }) {
    const row = { workspace_id: this.ws, name: m.name, supplier_material_id: m.supplierMaterialId, description: m.description, verification: m.verification, claims: m.claims, active: m.active };
    const r = m.id
      ? check(await this.sb.from("materials").update(row).eq("id", m.id).select().single())
      : check(await this.sb.from("materials").insert(row).select().single());
    return toMaterial(r as Row);
  }
  async listSizes() {
    return (check(await this.sb.from("product_sizes").select("*").eq("workspace_id", this.ws).order("kind").order("width_in")) as Row[]).map(toSize);
  }
  async saveSize(s: Omit<ProductSize, "id"> & { id?: string }) {
    const row = { workspace_id: this.ws, kind: s.kind, label: s.label, width_in: s.widthIn, height_in: s.heightIn, verification: s.verification, source: s.source, active: s.active };
    const r = s.id
      ? check(await this.sb.from("product_sizes").update(row).eq("id", s.id).select().single())
      : check(await this.sb.from("product_sizes").insert(row).select().single());
    return toSize(r as Row);
  }

  async listVariants(productId: string) {
    return (check(await this.sb.from("product_variants").select("*").eq("product_id", productId)) as Row[]).map(toVariant);
  }
  async saveVariant(v: Omit<ProductVariant, "id"> & { id?: string }) {
    const row = {
      workspace_id: this.ws,
      product_id: v.productId,
      material_id: v.materialId,
      size_id: v.sizeId,
      production_cost: v.productionCost,
      shipping_cost: v.shippingCost,
      price: v.price,
      currency: v.currency,
      cost_verified_at: v.costVerifiedAt,
      cost_source: v.costSource,
      active: v.active,
    };
    const r = v.id
      ? check(await this.sb.from("product_variants").update(row).eq("id", v.id).select().single())
      : check(await this.sb.from("product_variants").insert(row).select().single());
    return toVariant(r as Row);
  }
  async deleteVariant(id: string) {
    check(await this.sb.from("product_variants").delete().eq("id", id));
  }

  async getActiveFeeSchedule() {
    const r = check(
      await this.sb.from("fee_schedules").select("*").eq("workspace_id", this.ws).eq("is_active", true).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    );
    return r ? toFee(r as Row) : DEFAULT_FEE_SCHEDULE;
  }
  async saveFeeSchedule(f: FeeSchedule) {
    // Geçmiş korunur: eski tablo pasife alınır, yeni satır eklenir.
    check(await this.sb.from("fee_schedules").update({ is_active: false }).eq("workspace_id", this.ws).eq("is_active", true));
    const r = check(
      await this.sb
        .from("fee_schedules")
        .insert({
          workspace_id: this.ws,
          name: f.name,
          shop_country: f.shopCountry,
          listing_fee: f.listingFee,
          transaction_fee_pct: f.transactionFeePct,
          payment_processing_pct: f.paymentProcessingPct,
          payment_processing_fixed: f.paymentProcessingFixed,
          regulatory_fee_pct: f.regulatoryFeePct,
          currency_conversion_pct: f.currencyConversionPct,
          offsite_ads_pct: f.offsiteAdsPct,
          offsite_ads_cap: f.offsiteAdsCap,
          processing_includes_sales_tax: f.processingIncludesSalesTax,
          refund_reserve_pct: f.refundReservePct,
          currency: f.currency,
          verification: f.verification,
          source: f.source,
          verified_at: f.verifiedAt,
        })
        .select()
        .single(),
    );
    return toFee(r as Row);
  }

  async listArtwork(productId: string) {
    return (check(await this.sb.from("artwork_assets").select("*").eq("product_id", productId).order("created_at", { ascending: false })) as Row[]).map(toArtwork);
  }
  async getArtwork(id: string) {
    const r = check(await this.sb.from("artwork_assets").select("*").eq("id", id).maybeSingle());
    return r ? toArtwork(r as Row) : null;
  }
  async createArtwork(a: Omit<ArtworkAsset, "id" | "createdAt">) {
    const r = check(
      await this.sb
        .from("artwork_assets")
        .insert({
          workspace_id: this.ws,
          product_id: a.productId,
          design_version: a.designVersion,
          stage: a.stage,
          file_name: a.fileName,
          storage_path: a.storagePath,
          mime_type: a.mimeType,
          bytes: a.bytes,
          sha256: a.sha256,
          width_px: a.widthPx,
          height_px: a.heightPx,
          parent_asset_id: a.parentAssetId,
          created_by: this.userId,
        })
        .select()
        .single(),
    );
    return toArtwork(r as Row);
  }

  async listOrders({ sinceIso, includeDemo }: { sinceIso: string; includeDemo: boolean }) {
    let q = this.sb.from("orders").select("*").eq("workspace_id", this.ws).gte("ordered_at", sinceIso);
    if (!includeDemo) q = q.neq("origin", "DEMO");
    return (check(await q) as Row[]).map(toOrder);
  }
  async insertOrders(orders: Omit<Order, "id">[]) {
    const rows = orders.map((o) => ({
      workspace_id: this.ws,
      external_order_id: o.externalOrderId,
      ordered_at: o.orderedAt,
      is_sample: o.isSample,
      gross_revenue: o.grossRevenue,
      net_revenue: o.netRevenue,
      contribution_profit: o.contributionProfit,
      currency: o.currency,
      origin: o.origin,
    }));
    const res = check(await this.sb.from("orders").upsert(rows, { onConflict: "workspace_id,external_order_id", ignoreDuplicates: true }).select("id")) as Row[];
    return { inserted: res.length, skipped: rows.length - res.length };
  }
  async listDailyMetrics({ sinceDate, includeDemo }: { sinceDate: string; includeDemo: boolean }) {
    let q = this.sb.from("daily_product_metrics").select("*").eq("workspace_id", this.ws).is("product_id", null).gte("date", sinceDate);
    if (!includeDemo) q = q.neq("origin", "DEMO");
    return (check(await q) as Row[]).map((r) => ({
      date: r.date as string,
      visits: num(r.visits),
      adSpend: num(r.ad_spend),
      adRevenue: num(r.ad_revenue),
      activeListings: num(r.active_listings),
      origin: r.origin as DailyShopMetric["origin"],
    }));
  }
  async upsertDailyMetrics(rows: DailyShopMetric[]) {
    // Mağaza geneli satırlar: (gün, origin) başına bir satır; önce eskiyi sil, sonra ekle.
    for (const r of rows) {
      check(await this.sb.from("daily_product_metrics").delete().eq("workspace_id", this.ws).eq("date", r.date).eq("origin", r.origin).is("product_id", null));
    }
    check(
      await this.sb.from("daily_product_metrics").insert(
        rows.map((r) => ({ workspace_id: this.ws, date: r.date, visits: r.visits, ad_spend: r.adSpend, ad_revenue: r.adRevenue, active_listings: r.activeListings, origin: r.origin })),
      ),
    );
    return rows.length;
  }

  async logActivity(e: Omit<ActivityLog, "id" | "createdAt">) {
    check(
      await this.sb.from("activity_logs").insert({
        workspace_id: this.ws,
        actor_id: this.userId,
        actor_label: e.actor,
        action: e.action,
        entity_type: e.entityType,
        entity_id: e.entityId,
        details: e.details,
      }),
    );
  }
  async listActivity(opts: { entityId?: string; limit?: number } = {}) {
    let q = this.sb.from("activity_logs").select("*").eq("workspace_id", this.ws).order("created_at", { ascending: false }).limit(opts.limit ?? 50);
    if (opts.entityId) q = q.eq("entity_id", opts.entityId);
    return (check(await q) as Row[]).map((r) => ({
      id: String(r.id),
      actor: r.actor_label as string,
      action: r.action as string,
      entityType: r.entity_type as string,
      entityId: (r.entity_id as string) ?? null,
      details: (r.details as Record<string, unknown>) ?? {},
      createdAt: r.created_at as string,
    }));
  }

  private entityCheck<T>(res: { data: unknown; error: { message: string; code?: string } | null }): T {
    if (res.error?.code === "23505") throw new Error(DUPLICATE_MESSAGE);
    return check<T>(res);
  }
  async list<K extends EntityName>(entity: K, opts: { where?: EntityWhere<K>; limit?: number } = {}) {
    const def = ENTITIES[entity];
    let q = this.sb.from(def.table).select("*").eq("workspace_id", this.ws);
    for (const [k, v] of Object.entries(opts.where ?? {})) q = v === null ? q.is(toSnake(k), null) : q.eq(toSnake(k), v as string | number | boolean);
    const rows = this.entityCheck<Row[]>(await q.order(toSnake(def.sortField), { ascending: false }).limit(opts.limit ?? 1000));
    return rows.map((r) => rowToEntity(entity, r));
  }
  async get<K extends EntityName>(entity: K, id: string) {
    const r = this.entityCheck<Row | null>(await this.sb.from(ENTITIES[entity].table).select("*").eq("workspace_id", this.ws).eq("id", id).maybeSingle());
    return r ? rowToEntity(entity, r) : null;
  }
  async insert<K extends EntityName>(entity: K, rows: NewEntity<K>[]) {
    if (rows.length === 0) return [];
    const payload = rows.map((r) => ({ ...entityToRow(r as Record<string, unknown>), workspace_id: this.ws }));
    const out = this.entityCheck<Row[]>(await this.sb.from(ENTITIES[entity].table).insert(payload).select("*"));
    return out.map((r) => rowToEntity(entity, r));
  }
  async update<K extends EntityName>(entity: K, id: string, patch: EntityPatch<K>) {
    const def = ENTITIES[entity];
    const row = entityToRow(patch as Record<string, unknown>);
    if (def.hasUpdatedAt) row.updated_at = new Date().toISOString();
    const r = this.entityCheck<Row | null>(await this.sb.from(def.table).update(row).eq("workspace_id", this.ws).eq("id", id).select("*").maybeSingle());
    if (!r) throw new Error("Kayıt bulunamadı.");
    return rowToEntity(entity, r);
  }
  async remove<K extends EntityName>(entity: K, id: string) {
    this.entityCheck(await this.sb.from(ENTITIES[entity].table).delete().eq("workspace_id", this.ws).eq("id", id));
  }

  async clearDemoData() {
    let n = 0;
    for (const t of ["orders", "daily_product_metrics", "products"]) {
      const res = check(await this.sb.from(t).delete().eq("workspace_id", this.ws).eq("origin", "DEMO").select("id")) as Row[];
      n += res.length;
    }
    return n;
  }
  async countDemoRecords() {
    let n = 0;
    for (const t of ["orders", "daily_product_metrics", "products"]) {
      const { count, error } = await this.sb.from(t).select("id", { count: "exact", head: true }).eq("workspace_id", this.ws).eq("origin", "DEMO");
      if (error) throw new Error(error.message);
      n += count ?? 0;
    }
    return n;
  }
}
