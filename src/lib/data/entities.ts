/**
 * Araştırma / fırsat / üretim varlıklarının ortak tanımı. Her iki depo
 * (yerel JSON ve Supabase) bu tablo üzerinden genel CRUD uygular; alan adları
 * camelCase ↔ snake_case otomatik eşlenir.
 */
import type {
  Competitor,
  CompetitorListing,
  CompetitorSnapshot,
  DataSource,
  DesignVersion,
  Keyword,
  KeywordMetric,
  MarketEvidence,
  Opportunity,
  OpportunityScoreRecord,
  PinterestTrend,
  QcResult,
  SupplierCatalogItem,
} from "@/lib/domain/research";
import type { MockupAsset, MockupJob, MockupTemplate } from "@/lib/domain/mockup-records";
import type { FigureSpec, FigureVariant } from "@/lib/domain/figures";
import type { EtsyListing, ListingVersion } from "@/lib/domain/listing-records";
import type { PinMetric, PinterestBoard, PinterestContent } from "@/lib/domain/pinterest";
import type { ClientEarning, ClientOrder, FigureClient } from "@/lib/domain/client-orders";
import type { ClientPriceRule } from "@/lib/domain/client-pricing";
import type { ClientApplication } from "@/lib/domain/client-applications";
import type { FigureSizeCost } from "@/lib/domain/figure-sizes";
import type { FigureMaterial, MaterialUsage } from "@/lib/domain/figure-materials";
import type { ChannelListing, SalesChannel } from "@/lib/domain/channels";
import type { GeneralSpec, GeneralVariant, ProductCategory } from "@/lib/domain/product-categories";
import type { AiPrompt } from "@/lib/domain/ai-prompts";
import type { FigureListingAi } from "@/lib/domain/figure-listing-ai";

export interface EntityMap {
  dataSources: DataSource;
  marketResearch: MarketEvidence;
  competitors: Competitor;
  competitorListings: CompetitorListing;
  competitorSnapshots: CompetitorSnapshot;
  keywords: Keyword;
  keywordMetrics: KeywordMetric;
  pinterestTrends: PinterestTrend;
  opportunities: Opportunity;
  opportunityScores: OpportunityScoreRecord;
  designVersions: DesignVersion;
  supplierCatalog: SupplierCatalogItem;
  qcResults: QcResult;
  mockupTemplates: MockupTemplate;
  mockupJobs: MockupJob;
  mockupAssets: MockupAsset;
  figureSpecs: FigureSpec;
  figureVariants: FigureVariant;
  etsyListings: EtsyListing;
  listingVersions: ListingVersion;
  pinterestBoards: PinterestBoard;
  pinterestContent: PinterestContent;
  pinMetrics: PinMetric;
  figureClients: FigureClient;
  clientOrders: ClientOrder;
  clientEarnings: ClientEarning;
  clientPriceRules: ClientPriceRule;
  aiPrompts: AiPrompt;
  figureListingAi: FigureListingAi;
  figureSizeCosts: FigureSizeCost;
  clientApplications: ClientApplication;
  figureMaterials: FigureMaterial;
  figureMaterialUsage: MaterialUsage;
  productCategories: ProductCategory;
  generalSpecs: GeneralSpec;
  generalVariants: GeneralVariant;
  salesChannels: SalesChannel;
  channelListings: ChannelListing;
}
export type EntityName = keyof EntityMap;

/** Sunucunun (veya yerel deponun) doldurduğu alanlar. */
type AutoFields = "id" | "createdAt" | "updatedAt";
export type NewEntity<K extends EntityName> = Omit<EntityMap[K], Extract<keyof EntityMap[K], AutoFields>>;
export type EntityPatch<K extends EntityName> = Partial<NewEntity<K>>;
export type EntityWhere<K extends EntityName> = Partial<{ [F in keyof EntityMap[K]]: string | number | boolean | null }>;

export interface EntityDef {
  table: string;
  /** Sıralama alanı (azalan). */
  sortField: string;
  hasCreatedAt: boolean;
  hasUpdatedAt: boolean;
  numeric: string[];
  arrays: string[];
  /** Benzersizlik kuralları (DB unique kısıtlarının yerel karşılığı). */
  unique: string[][];
  /** Silmede alt kayıtlara etkisi (DB foreign key davranışının yerel karşılığı). */
  children: { entity: EntityName; fk: string; mode: "cascade" | "setNull" }[];
}

export const ENTITIES: Record<EntityName, EntityDef> = {
  dataSources: {
    table: "data_sources",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [],
    children: [
      { entity: "marketResearch", fk: "dataSourceId", mode: "setNull" },
      { entity: "keywordMetrics", fk: "dataSourceId", mode: "setNull" },
      { entity: "competitorSnapshots", fk: "dataSourceId", mode: "setNull" },
    ],
  },
  marketResearch: {
    table: "market_research",
    sortField: "collectedAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: ["metricValue", "confidence"],
    arrays: [],
    unique: [],
    children: [],
  },
  competitors: {
    table: "competitors",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [["shopName"]],
    children: [{ entity: "competitorListings", fk: "competitorId", mode: "setNull" }],
  },
  competitorListings: {
    table: "competitor_listings",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: ["dominantColors", "materialOptions", "sizeOptions", "seoKeywordClusters"],
    unique: [["etsyListingId"]],
    children: [{ entity: "competitorSnapshots", fk: "competitorListingId", mode: "cascade" }],
  },
  competitorSnapshots: {
    table: "competitor_snapshots",
    sortField: "observedAt",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: [
      "reviewCount",
      "favoriteCount",
      "rating",
      "estimatedSales",
      "estimatedRevenue",
      "samplePrice",
      "fullSizePrice",
      "regularPrice",
      "discountedPrice",
      "shippingPrice",
    ],
    arrays: ["imageUrls"],
    unique: [],
    children: [],
  },
  keywords: {
    table: "keywords",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [["phrase", "market"]],
    children: [{ entity: "keywordMetrics", fk: "keywordId", mode: "cascade" }],
  },
  keywordMetrics: {
    table: "keyword_metrics",
    sortField: "collectedAt",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: ["metricValue", "confidence"],
    arrays: [],
    unique: [],
    children: [],
  },
  pinterestTrends: {
    table: "pinterest_trends",
    sortField: "observedAt",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: ["trendIndex", "growthPct", "confidence"],
    arrays: ["colorPalette"],
    unique: [],
    children: [],
  },
  opportunities: {
    table: "product_opportunities",
    sortField: "updatedAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: ["secondaryKeywords", "competitorRefs", "recommendedPalette", "mainMotifs", "riskFactors"],
    unique: [],
    children: [{ entity: "opportunityScores", fk: "opportunityId", mode: "cascade" }],
  },
  opportunityScores: {
    table: "opportunity_scores",
    sortField: "computedAt",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: ["opportunityScore", "dataConfidence", "coveragePct"],
    arrays: ["missingFactors"],
    unique: [],
    children: [],
  },
  designVersions: {
    table: "design_versions",
    sortField: "version",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [["productId", "version"]],
    children: [],
  },
  supplierCatalog: {
    table: "supplier_catalog",
    sortField: "validFrom",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: ["width", "height", "productionCost", "shippingCost"],
    arrays: ["certifications"],
    unique: [],
    children: [],
  },
  qcResults: {
    table: "quality_control_results",
    sortField: "checkedAt",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: ["score"],
    arrays: [],
    unique: [],
    children: [],
  },
  mockupTemplates: {
    table: "mockup_templates",
    sortField: "updatedAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["wallWidthIn", "wallHeightIn"],
    arrays: ["stylingTags", "occlusionPolygons"],
    unique: [],
    children: [
      { entity: "mockupJobs", fk: "templateId", mode: "setNull" },
      { entity: "mockupAssets", fk: "templateId", mode: "setNull" },
    ],
  },
  mockupJobs: {
    table: "mockup_jobs",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [],
    children: [{ entity: "mockupAssets", fk: "mockupJobId", mode: "cascade" }],
  },
  mockupAssets: {
    table: "mockup_assets",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [],
    children: [{ entity: "qcResults", fk: "mockupAssetId", mode: "cascade" }],
  },
  figureSpecs: {
    table: "figure_specs",
    sortField: "updatedAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["partCount"],
    arrays: ["finishes"],
    unique: [["productId"]],
    children: [],
  },
  figureVariants: {
    table: "figure_variants",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["materialQty", "printHours", "prepHours", "paintHours", "extraCost", "packagingCost", "shippingCost", "shippingCharged", "price"],
    arrays: [],
    unique: [["productId", "sizeId", "finish"]],
    children: [],
  },
  etsyListings: {
    table: "etsy_listings",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: [],
    unique: [["productId"]],
    children: [{ entity: "listingVersions", fk: "listingId", mode: "cascade" }],
  },
  listingVersions: {
    table: "listing_versions",
    sortField: "version",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: ["secondaryKeywords", "tags", "altTexts", "galleryPlan", "variations", "pinterest", "seoStrategy", "differentiation"],
    unique: [["listingId", "version"]],
    children: [{ entity: "pinterestContent", fk: "listingVersionId", mode: "setNull" }],
  },
  pinterestBoards: {
    table: "pinterest_boards",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: false,
    numeric: [],
    arrays: ["topics"],
    unique: [["name"]],
    children: [{ entity: "pinterestContent", fk: "boardId", mode: "setNull" }],
  },
  pinterestContent: {
    table: "pinterest_content",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["designVersion"],
    arrays: ["keywords"],
    unique: [],
    children: [{ entity: "pinMetrics", fk: "contentId", mode: "cascade" }],
  },
  pinMetrics: {
    table: "pinterest_pin_metrics",
    sortField: "periodEnd",
    hasCreatedAt: false,
    hasUpdatedAt: false,
    numeric: ["impressions", "saves", "pinClicks", "outboundClicks"],
    arrays: [],
    unique: [["contentId", "periodStart", "periodEnd"]],
    children: [],
  },
  figureClients: {
    table: "figure_clients",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: [],
    unique: [["name"]],
    children: [
      { entity: "clientOrders", fk: "clientId", mode: "cascade" },
      { entity: "clientEarnings", fk: "clientId", mode: "cascade" },
      { entity: "clientPriceRules", fk: "clientId", mode: "cascade" },
      { entity: "clientApplications", fk: "clientId", mode: "setNull" },
    ],
  },
  clientOrders: {
    table: "client_orders",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["itemTotal", "quantity", "unitPrice", "amountDue"],
    arrays: [],
    unique: [["clientId", "dedupeKey"]],
    children: [],
  },
  clientEarnings: {
    table: "client_earnings",
    sortField: "periodMonth",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["grossSales", "etsyFees", "adSpend", "netEarnings", "ourShare"],
    arrays: [],
    unique: [["clientId", "periodMonth"]],
    children: [],
  },
  clientPriceRules: {
    table: "client_price_rules",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["unitPrice"],
    arrays: [],
    unique: [],
    children: [{ entity: "clientOrders", fk: "priceRuleId", mode: "setNull" }],
  },
  aiPrompts: {
    table: "ai_prompts",
    sortField: "updatedAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: [],
    unique: [["promptKey"]],
    children: [],
  },
  figureListingAi: {
    table: "figure_listing_ai",
    sortField: "updatedAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: ["tags", "notes"],
    unique: [["productId"]],
    children: [],
  },
  figureSizeCosts: {
    table: "figure_size_costs",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["materialCost", "printCost", "prepCost", "paintCost", "packagingCost", "shippingCost", "otherCost", "printHours"],
    arrays: [],
    unique: [["sizeId", "finish"]],
    children: [],
  },
  clientApplications: {
    table: "client_applications",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: [],
    unique: [],
    children: [],
  },
  figureMaterials: {
    table: "figure_materials",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["packSize", "packPrice"],
    arrays: [],
    unique: [["name"]],
    children: [],
  },
  figureMaterialUsage: {
    table: "figure_size_material_usage",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["quantity"],
    arrays: [],
    unique: [["sizeId", "finish", "materialId"]],
    children: [],
  },
  productCategories: {
    table: "product_categories",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: ["optionNames"],
    unique: [["name"]],
    children: [],
  },
  generalSpecs: {
    table: "general_specs",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: ["tags"],
    unique: [["productId"]],
    children: [],
  },
  generalVariants: {
    table: "general_variants",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["unitCost", "shippingCost", "shippingCharged", "price"],
    arrays: [],
    unique: [["productId", "option1", "option2", "option3"]],
    children: [],
  },
  salesChannels: {
    table: "sales_channels",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: ["priceAdjustmentPct", "commissionPct", "paymentPct", "paymentFixed"],
    arrays: [],
    unique: [["name"]],
    children: [{ entity: "channelListings", fk: "channelId", mode: "cascade" }],
  },
  channelListings: {
    table: "channel_listings",
    sortField: "createdAt",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    numeric: [],
    arrays: [],
    unique: [["productId", "channelId"]],
    children: [],
  },
};

export const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
export const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** DB satırını domain nesnesine çevirir (numeric → number, null dizi → []). */
export function rowToEntity<K extends EntityName>(entity: K, row: Record<string, unknown>): EntityMap[K] {
  const def = ENTITIES[entity];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "workspace_id") continue;
    out[toCamel(k)] = v;
  }
  for (const f of def.numeric) if (out[f] !== null && out[f] !== undefined) out[f] = Number(out[f]);
  for (const f of def.arrays) out[f] ??= [];
  return out as unknown as EntityMap[K];
}

export function entityToRow(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (v !== undefined && k !== "id" && k !== "createdAt") out[toSnake(k)] = v;
  return out;
}

export function uniqueViolation(entity: EntityName, rows: Record<string, unknown>[], candidate: Record<string, unknown>, selfId?: string) {
  for (const fields of ENTITIES[entity].unique) {
    if (fields.some((f) => candidate[f] === null || candidate[f] === undefined)) continue;
    if (rows.some((r) => r.id !== selfId && fields.every((f) => r[f] === candidate[f]))) return fields;
  }
  return null;
}

export const DUPLICATE_MESSAGE = "Bu kayıt zaten var (benzersizlik kuralı).";
