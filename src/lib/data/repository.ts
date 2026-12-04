/**
 * Veri erişim sözleşmesi. İki uygulaması var:
 *  - LocalRepository: Supabase yokken geliştirme/deneme için JSON dosyası.
 *  - SupabaseRepository: üretim (RLS ile).
 * UI ve servisler yalnızca bu arayüzü kullanır.
 */
import type {
  ActivityLog,
  ArtworkAsset,
  BrandSettings,
  Collection,
  DailyShopMetric,
  DataOrigin,
  FeeSchedule,
  LifecycleStatus,
  Material,
  Order,
  Product,
  ProductSize,
  ProductType,
  ProductVariant,
} from "@/lib/domain/types";
import type { EntityMap, EntityName, EntityPatch, EntityWhere, NewEntity } from "./entities";

export interface ProductFilter {
  search?: string;
  status?: LifecycleStatus;
  productType?: ProductType;
  collectionId?: string;
  includeDemo?: boolean;
  sort?: "updated" | "name" | "score" | "sku";
}

export type ProductCreate = Omit<Product, "id" | "sku" | "createdAt" | "updatedAt" | "designVersion" | "qcStatus" | "origin"> & {
  origin?: DataOrigin;
};
export type ProductUpdate = Partial<Omit<Product, "id" | "sku" | "createdAt" | "updatedAt" | "origin">>;

export interface Repository {
  readonly mode: "local" | "supabase";

  getBrandSettings(): Promise<BrandSettings>;
  updateBrandSettings(s: BrandSettings): Promise<BrandSettings>;

  listCollections(): Promise<Collection[]>;
  createCollection(c: Pick<Collection, "name" | "family" | "description">): Promise<Collection>;

  listProducts(filter?: ProductFilter): Promise<Product[]>;
  getProduct(id: string): Promise<Product | null>;
  createProduct(p: ProductCreate): Promise<Product>;
  updateProduct(id: string, patch: ProductUpdate): Promise<Product>;

  listMaterials(): Promise<Material[]>;
  saveMaterial(m: Omit<Material, "id"> & { id?: string }): Promise<Material>;
  listSizes(): Promise<ProductSize[]>;
  saveSize(s: Omit<ProductSize, "id"> & { id?: string }): Promise<ProductSize>;

  listVariants(productId: string): Promise<ProductVariant[]>;
  saveVariant(v: Omit<ProductVariant, "id"> & { id?: string }): Promise<ProductVariant>;
  deleteVariant(id: string): Promise<void>;

  getActiveFeeSchedule(): Promise<FeeSchedule>;
  saveFeeSchedule(f: FeeSchedule): Promise<FeeSchedule>;

  listArtwork(productId: string): Promise<ArtworkAsset[]>;
  createArtwork(a: Omit<ArtworkAsset, "id" | "createdAt">): Promise<ArtworkAsset>;
  getArtwork(id: string): Promise<ArtworkAsset | null>;

  listOrders(opts: { sinceIso: string; includeDemo: boolean }): Promise<Order[]>;
  insertOrders(orders: Omit<Order, "id">[]): Promise<{ inserted: number; skipped: number }>;
  listDailyMetrics(opts: { sinceDate: string; includeDemo: boolean }): Promise<DailyShopMetric[]>;
  upsertDailyMetrics(rows: DailyShopMetric[]): Promise<number>;

  logActivity(e: Omit<ActivityLog, "id" | "createdAt">): Promise<void>;
  listActivity(opts?: { entityId?: string; limit?: number }): Promise<ActivityLog[]>;

  // ── Araştırma / fırsat / üretim varlıkları (genel CRUD, bkz. entities.ts) ──
  /** Kayıtları sıralama alanına göre azalan döndürür. `where` eşitlik filtresidir. */
  list<K extends EntityName>(entity: K, opts?: { where?: EntityWhere<K>; limit?: number }): Promise<EntityMap[K][]>;
  get<K extends EntityName>(entity: K, id: string): Promise<EntityMap[K] | null>;
  /** Toplu ekleme; ya hepsi eklenir ya hiçbiri. */
  insert<K extends EntityName>(entity: K, rows: NewEntity<K>[]): Promise<EntityMap[K][]>;
  update<K extends EntityName>(entity: K, id: string, patch: EntityPatch<K>): Promise<EntityMap[K]>;
  remove<K extends EntityName>(entity: K, id: string): Promise<void>;

  /** Demo kayıtlarını siler (origin = DEMO). Gerçek veriye dokunmaz. */
  clearDemoData(): Promise<number>;
  countDemoRecords(): Promise<number>;
}
