/**
 * Yerel JSON deposu. Supabase yapılandırılmadığında kullanılır.
 * Tek süreçli geliştirme içindir; yazmalar atomik (tmp + rename) ve sıralıdır.
 * Üretim ortamında SupabaseRepository kullanılmalıdır.
 */
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_FEE_SCHEDULE, normalizeFeeSchedule } from "@/lib/domain/defaults";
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
import { DUPLICATE_MESSAGE, ENTITIES, uniqueViolation, type EntityMap, type EntityName, type EntityPatch, type EntityWhere, type NewEntity } from "./entities";
import type { ProductCreate, ProductFilter, ProductUpdate, Repository } from "./repository";

interface LocalDb {
  version: 1;
  skuCounter: number;
  brand: BrandSettings;
  collections: Collection[];
  products: Product[];
  materials: Material[];
  sizes: ProductSize[];
  variants: ProductVariant[];
  feeSchedule: FeeSchedule;
  artwork: ArtworkAsset[];
  orders: Order[];
  dailyMetrics: DailyShopMetric[];
  activity: ActivityLog[];
  /** Faz 2+ varlıkları; eski dosyalarda yok olabilir. */
  entities?: Partial<Record<EntityName, Record<string, unknown>[]>>;
}

function table(db: LocalDb, entity: EntityName) {
  db.entities ??= {};
  return (db.entities[entity] ??= []);
}

function freshDb(businessType: BusinessType, shopName?: string): LocalDb {
  const catalog = defaultCatalogFor(businessType);
  return {
    version: 1,
    skuCounter: 0,
    brand: { ...defaultBrandFor(businessType, shopName), updatedAt: new Date().toISOString() },
    collections: catalog.collections.map((name) => ({
      id: randomUUID(),
      name,
      family: name.split(" ")[0],
      description: null,
      createdAt: new Date().toISOString(),
    })),
    products: [],
    materials: catalog.materials.map((m) => ({ ...m, id: randomUUID() })),
    sizes: catalog.sizes.map((s) => ({ ...s, id: randomUUID() })),
    variants: [],
    feeSchedule: { ...DEFAULT_FEE_SCHEDULE },
    artwork: [],
    orders: [],
    dailyMetrics: [],
    activity: [],
    // Supabase'deki workspaces_default_channel tetikleyicisinin karşılığı: her mağaza Etsy ile başlar.
    entities: {
      salesChannels: [
        { id: randomUUID(), kind: "ETSY", name: "Etsy", url: null, priceAdjustmentPct: 0, commissionPct: null, paymentPct: null, paymentFixed: null, active: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
      ],
    },
  };
}

export const formatSku = (n: number, prefix = "VF") => `${prefix}-${String(n).padStart(4, "0")}`;

export interface LocalShopOptions {
  /** Veri dosyası adı; varsayılan mağaza için "local-db.json". */
  fileName?: string;
  businessType?: BusinessType;
  skuPrefix?: string;
  shopName?: string;
}

export class LocalRepository implements Repository {
  readonly mode = "local" as const;
  private file: string;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly businessType: BusinessType;
  private readonly skuPrefix: string;
  private readonly shopName?: string;

  constructor(dataDir: string, opts: LocalShopOptions = {}) {
    this.file = path.resolve(dataDir, opts.fileName ?? "local-db.json");
    this.businessType = opts.businessType ?? "WALLPAPER_POD";
    this.skuPrefix = opts.skuPrefix ?? "VF";
    this.shopName = opts.shopName;
  }

  private init: Promise<void> | null = null;

  /** Dosya yoksa bir kez oluşturur (eşzamanlı ilk isteklerde yarış olmaz). */
  private ensureFile() {
    this.init ??= readFile(this.file, "utf8").then(
      () => undefined,
      async (err: NodeJS.ErrnoException) => {
        if (err.code !== "ENOENT") throw err;
        await this.save(freshDb(this.businessType, this.shopName));
      },
    );
    return this.init;
  }

  private async load(): Promise<LocalDb> {
    await this.ensureFile();
    return JSON.parse(await readFile(this.file, "utf8")) as LocalDb;
  }

  private async save(db: LocalDb) {
    await mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(db, null, 2));
    await rename(tmp, this.file);
  }

  /** Okuma-değiştirme-yazma işlemlerini sıraya koyar. */
  private mutate<T>(fn: (db: LocalDb) => T | Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      const db = await this.load();
      const result = await fn(db);
      await this.save(db);
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private read<T>(fn: (db: LocalDb) => T): Promise<T> {
    return this.queue.then(async () => fn(await this.load()));
  }

  getBrandSettings() {
    return this.read((db) => db.brand);
  }
  updateBrandSettings(s: BrandSettings) {
    return this.mutate((db) => (db.brand = { ...s, updatedAt: new Date().toISOString() }));
  }

  listCollections() {
    return this.read((db) => [...db.collections].sort((a, b) => a.name.localeCompare(b.name)));
  }
  createCollection(c: Pick<Collection, "name" | "family" | "description">) {
    return this.mutate((db) => {
      if (db.collections.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) throw new Error("Bu koleksiyon zaten var.");
      const row: Collection = { ...c, id: randomUUID(), createdAt: new Date().toISOString() };
      db.collections.push(row);
      return row;
    });
  }

  listProducts(filter: ProductFilter = {}) {
    return this.read((db) => {
      let rows = db.products.filter((p) => filter.includeDemo || p.origin !== "DEMO");
      if (filter.status) rows = rows.filter((p) => p.status === filter.status);
      if (filter.productType) rows = rows.filter((p) => p.productType === filter.productType);
      if (filter.collectionId) rows = rows.filter((p) => p.collectionId === filter.collectionId);
      if (filter.search) {
        const q = filter.search.toLowerCase();
        rows = rows.filter((p) => [p.name, p.sku, p.primaryKeyword ?? "", p.designStyle ?? ""].some((x) => x.toLowerCase().includes(q)));
      }
      const sort = filter.sort ?? "updated";
      rows.sort((a, b) =>
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "sku"
            ? a.sku.localeCompare(b.sku)
            : sort === "score"
              ? (b.opportunityScore ?? -1) - (a.opportunityScore ?? -1)
              : b.updatedAt.localeCompare(a.updatedAt),
      );
      return rows;
    });
  }
  getProduct(id: string) {
    return this.read((db) => db.products.find((p) => p.id === id) ?? null);
  }
  createProduct(p: ProductCreate) {
    return this.mutate((db) => {
      db.skuCounter += 1;
      const now = new Date().toISOString();
      const row: Product = {
        ...p,
        id: randomUUID(),
        sku: formatSku(db.skuCounter, this.skuPrefix),
        designVersion: 1,
        qcStatus: "NOT_STARTED",
        origin: p.origin ?? "REAL",
        createdAt: now,
        updatedAt: now,
      };
      db.products.push(row);
      return row;
    });
  }
  updateProduct(id: string, patch: ProductUpdate) {
    return this.mutate((db) => {
      const i = db.products.findIndex((p) => p.id === id);
      if (i < 0) throw new Error("Ürün bulunamadı.");
      db.products[i] = { ...db.products[i], ...patch, updatedAt: new Date().toISOString() };
      return db.products[i];
    });
  }

  listMaterials() {
    return this.read((db) => db.materials);
  }
  saveMaterial(m: Omit<Material, "id"> & { id?: string }) {
    return this.mutate((db) => {
      const row: Material = { ...m, id: m.id ?? randomUUID() };
      const i = db.materials.findIndex((x) => x.id === row.id);
      if (i >= 0) db.materials[i] = row;
      else db.materials.push(row);
      return row;
    });
  }
  listSizes() {
    return this.read((db) => db.sizes);
  }
  saveSize(s: Omit<ProductSize, "id"> & { id?: string }) {
    return this.mutate((db) => {
      const row: ProductSize = { ...s, id: s.id ?? randomUUID() };
      const i = db.sizes.findIndex((x) => x.id === row.id);
      if (i >= 0) db.sizes[i] = row;
      else db.sizes.push(row);
      return row;
    });
  }

  listVariants(productId: string) {
    return this.read((db) => db.variants.filter((v) => v.productId === productId));
  }
  saveVariant(v: Omit<ProductVariant, "id"> & { id?: string }) {
    return this.mutate((db) => {
      const dup = db.variants.find(
        (x) => x.productId === v.productId && x.materialId === v.materialId && x.sizeId === v.sizeId && x.id !== v.id,
      );
      if (dup) throw new Error("Bu malzeme × ölçü varyasyonu zaten var.");
      const row: ProductVariant = { ...v, id: v.id ?? randomUUID() };
      const i = db.variants.findIndex((x) => x.id === row.id);
      if (i >= 0) db.variants[i] = row;
      else db.variants.push(row);
      return row;
    });
  }
  deleteVariant(id: string) {
    return this.mutate((db) => {
      db.variants = db.variants.filter((v) => v.id !== id);
    });
  }

  getActiveFeeSchedule() {
    return this.read((db) => normalizeFeeSchedule(db.feeSchedule));
  }
  saveFeeSchedule(f: FeeSchedule) {
    return this.mutate((db) => (db.feeSchedule = f));
  }

  listArtwork(productId: string) {
    return this.read((db) => db.artwork.filter((a) => a.productId === productId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  getArtwork(id: string) {
    return this.read((db) => db.artwork.find((a) => a.id === id) ?? null);
  }
  createArtwork(a: Omit<ArtworkAsset, "id" | "createdAt">) {
    return this.mutate((db) => {
      if (db.artwork.some((x) => x.storagePath === a.storagePath)) throw new Error("Bu depolama yolu zaten kullanılıyor (overwrite yasak).");
      const row: ArtworkAsset = { ...a, id: randomUUID(), createdAt: new Date().toISOString() };
      db.artwork.push(row);
      return row;
    });
  }

  listOrders({ sinceIso, includeDemo }: { sinceIso: string; includeDemo: boolean }) {
    return this.read((db) => db.orders.filter((o) => o.orderedAt >= sinceIso && (includeDemo || o.origin !== "DEMO")));
  }
  insertOrders(orders: Omit<Order, "id">[]) {
    return this.mutate((db) => {
      let inserted = 0;
      let skipped = 0;
      for (const o of orders) {
        if (o.externalOrderId && db.orders.some((x) => x.externalOrderId === o.externalOrderId && x.origin === o.origin)) {
          skipped++;
          continue;
        }
        db.orders.push({ ...o, id: randomUUID() });
        inserted++;
      }
      return { inserted, skipped };
    });
  }
  listDailyMetrics({ sinceDate, includeDemo }: { sinceDate: string; includeDemo: boolean }) {
    return this.read((db) => db.dailyMetrics.filter((m) => m.date >= sinceDate && (includeDemo || m.origin !== "DEMO")));
  }
  upsertDailyMetrics(rows: DailyShopMetric[]) {
    return this.mutate((db) => {
      for (const r of rows) {
        const i = db.dailyMetrics.findIndex((x) => x.date === r.date && x.origin === r.origin);
        if (i >= 0) db.dailyMetrics[i] = r;
        else db.dailyMetrics.push(r);
      }
      return rows.length;
    });
  }

  logActivity(e: Omit<ActivityLog, "id" | "createdAt">) {
    return this.mutate((db) => {
      db.activity.push({ ...e, id: randomUUID(), createdAt: new Date().toISOString() });
      if (db.activity.length > 5000) db.activity = db.activity.slice(-5000);
    });
  }
  listActivity(opts: { entityId?: string; limit?: number } = {}) {
    return this.read((db) =>
      db.activity
        .filter((a) => !opts.entityId || a.entityId === opts.entityId)
        .slice(-(opts.limit ?? 50))
        .reverse(),
    );
  }

  list<K extends EntityName>(entity: K, opts: { where?: EntityWhere<K>; limit?: number } = {}) {
    return this.read((db) => {
      const def = ENTITIES[entity];
      const where = Object.entries(opts.where ?? {});
      const rows = table(db, entity)
        .filter((r) => where.every(([k, v]) => (r[k] ?? null) === v))
        .sort((a, b) => {
          const x = a[def.sortField] as string | number;
          const y = b[def.sortField] as string | number;
          return x < y ? 1 : x > y ? -1 : 0;
        });
      return structuredClone(rows.slice(0, opts.limit ?? 5000)) as unknown as EntityMap[K][];
    });
  }
  get<K extends EntityName>(entity: K, id: string) {
    return this.read((db) => {
      const row = table(db, entity).find((r) => r.id === id);
      return row ? (structuredClone(row) as unknown as EntityMap[K]) : null;
    });
  }
  insert<K extends EntityName>(entity: K, rows: NewEntity<K>[]) {
    return this.mutate((db) => {
      const def = ENTITIES[entity];
      const t = table(db, entity);
      const now = new Date().toISOString();
      const created: Record<string, unknown>[] = [];
      for (const r of rows) {
        const row: Record<string, unknown> = { ...(r as Record<string, unknown>), id: randomUUID() };
        if (def.hasCreatedAt) row.createdAt = now;
        if (def.hasUpdatedAt) row.updatedAt = now;
        for (const f of def.arrays) row[f] ??= [];
        if (uniqueViolation(entity, [...t, ...created], row)) throw new Error(DUPLICATE_MESSAGE);
        created.push(row);
      }
      t.push(...created);
      return structuredClone(created) as unknown as EntityMap[K][];
    });
  }
  update<K extends EntityName>(entity: K, id: string, patch: EntityPatch<K>) {
    return this.mutate((db) => {
      const t = table(db, entity);
      const i = t.findIndex((r) => r.id === id);
      if (i < 0) throw new Error("Kayıt bulunamadı.");
      const clean = Object.fromEntries(Object.entries(patch as Record<string, unknown>).filter(([, v]) => v !== undefined));
      const next: Record<string, unknown> = { ...t[i], ...clean, id };
      if (ENTITIES[entity].hasUpdatedAt) next.updatedAt = new Date().toISOString();
      if (uniqueViolation(entity, t, next, id)) throw new Error(DUPLICATE_MESSAGE);
      t[i] = next;
      return structuredClone(next) as unknown as EntityMap[K];
    });
  }
  remove<K extends EntityName>(entity: K, id: string) {
    return this.mutate((db) => {
      const drop = (e: EntityName, ids: Set<string>) => {
        if (ids.size === 0) return;
        db.entities![e] = table(db, e).filter((r) => !ids.has(r.id as string));
        for (const c of ENTITIES[e].children) {
          const kids = table(db, c.entity).filter((r) => ids.has(r[c.fk] as string));
          if (c.mode === "cascade") drop(c.entity, new Set(kids.map((k) => k.id as string)));
          else for (const k of kids) k[c.fk] = null;
        }
      };
      drop(entity, new Set([id]));
    });
  }

  clearDemoData() {
    return this.mutate((db) => {
      const before = db.orders.length + db.dailyMetrics.length + db.products.length;
      const demoProductIds = new Set(db.products.filter((p) => p.origin === "DEMO").map((p) => p.id));
      db.orders = db.orders.filter((o) => o.origin !== "DEMO");
      db.dailyMetrics = db.dailyMetrics.filter((m) => m.origin !== "DEMO");
      db.products = db.products.filter((p) => p.origin !== "DEMO");
      db.variants = db.variants.filter((v) => !demoProductIds.has(v.productId));
      return before - (db.orders.length + db.dailyMetrics.length + db.products.length);
    });
  }
  countDemoRecords() {
    return this.read(
      (db) =>
        db.orders.filter((o) => o.origin === "DEMO").length +
        db.dailyMetrics.filter((m) => m.origin === "DEMO").length +
        db.products.filter((p) => p.origin === "DEMO").length,
    );
  }
}
