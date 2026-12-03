/**
 * Yayına hazırlık kontrolleri (spec §25) ve müşteri iddiası koruması (spec §19–20).
 * Modüller bağımsız çalışır; bu kontroller yalnızca READY_TO_PUBLISH ve
 * PUBLISHED geçişlerinde zorunludur.
 */
import type { LifecycleStatus, Material, ProductSize, VerificationStatus } from "./types";

export interface ReadinessInput {
  artworkVerified: boolean;
  productTypeVerified: boolean;
  sizes: Pick<ProductSize, "label" | "verification">[];
  materials: Pick<Material, "name" | "verification">[];
  requiredMockupsChecked: boolean;
  seoValidated: boolean;
  variantsValidated: boolean;
  pricingChecked: boolean;
  unverifiedClaims: string[];
}

export interface ReadinessResult {
  ready: boolean;
  checks: { key: string; label: string; passed: boolean; detail?: string }[];
}

const verified = (v: VerificationStatus) => v === "VERIFIED";

export function checkReadyToPublish(input: ReadinessInput): ReadinessResult {
  const unverifiedSizes = input.sizes.filter((s) => !verified(s.verification)).map((s) => s.label);
  const unverifiedMaterials = input.materials.filter((m) => !verified(m.verification)).map((m) => m.name);
  const checks = [
    { key: "artwork", label: "Artwork doğrulandı", passed: input.artworkVerified },
    { key: "productType", label: "Ürün tipi doğrulandı", passed: input.productTypeVerified },
    {
      key: "sizes",
      label: "Üretim ölçüleri doğrulandı",
      passed: input.sizes.length > 0 && unverifiedSizes.length === 0,
      detail: input.sizes.length === 0 ? "Ölçü yok." : unverifiedSizes.length ? `Doğrulanmamış: ${unverifiedSizes.join(", ")}` : undefined,
    },
    {
      key: "materials",
      label: "Malzeme seçenekleri doğrulandı",
      passed: input.materials.length > 0 && unverifiedMaterials.length === 0,
      detail:
        input.materials.length === 0 ? "Malzeme yok." : unverifiedMaterials.length ? `Doğrulanmamış: ${unverifiedMaterials.join(", ")}` : undefined,
    },
    { key: "mockups", label: "Gerekli mockup'lar kontrol edildi", passed: input.requiredMockupsChecked },
    { key: "seo", label: "SEO alanları doğrulandı", passed: input.seoValidated },
    { key: "variants", label: "Varyasyonlar doğrulandı", passed: input.variantsValidated },
    { key: "pricing", label: "Fiyatlandırma kontrol edildi", passed: input.pricingChecked },
    {
      key: "claims",
      label: "Müşteriye yönelik iddialar doğrulandı",
      passed: input.unverifiedClaims.length === 0,
      detail: input.unverifiedClaims.length ? `Doğrulanmamış iddialar: ${input.unverifiedClaims.join(", ")}` : undefined,
    },
  ];
  return { ready: checks.every((c) => c.passed), checks };
}

/** Kullanıcı onayı gerektiren geçişler (yayın, harcama). */
export const APPROVAL_REQUIRED_TRANSITIONS: LifecycleStatus[] = ["PUBLISHED", "SCALING"];

export function requiresUserApproval(to: LifecycleStatus) {
  return APPROVAL_REQUIRED_TRANSITIONS.includes(to);
}

/**
 * Doğrulanmadıkça kullanılmaması gereken müşteri iddiaları (spec §20).
 * Anahtar: normalize iddia; değer: metin içinde aranacak kalıplar.
 */
export const RESTRICTED_CLAIMS: Record<string, RegExp> = {
  "free worldwide shipping": /free\s+worldwide\s+shipping/i,
  "made in usa": /made\s+in\s+(the\s+)?usa|made\s+in\s+america/i,
  "guaranteed delivery": /guaranteed\s+delivery/i,
  "eco-friendly": /eco[-\s]?friendly/i,
  "non-toxic": /non[-\s]?toxic/i,
  fireproof: /fire[-\s]?proof|class\s+a\s+fire/i,
  waterproof: /water[-\s]?proof/i,
  "removable without damage": /remov(e|able)\s+without\s+(any\s+)?damage|damage[-\s]free\s+remov/i,
  "pvc-free": /pvc[-\s]?free/i,
  "voc-free": /voc[-\s]?free|low[-\s]?voc/i,
  "formaldehyde-free": /formaldehyde[-\s]?free/i,
  greenguard: /greenguard/i,
  "water-based inks": /water[-\s]?based\s+ink/i,
  washable: /\bwashable\b/i,
};

/**
 * Metindeki kısıtlı iddiaları bulur ve onaylı iddia listesinde olmayanları döndürür.
 * approvedClaims: ilgili ürün/malzeme için belgeyle doğrulanmış iddialar.
 */
export function findUnverifiedClaims(text: string, approvedClaims: string[]): string[] {
  const approved = new Set(approvedClaims.map((c) => c.trim().toLowerCase()));
  return Object.entries(RESTRICTED_CLAIMS)
    .filter(([claim, re]) => re.test(text) && !approved.has(claim))
    .map(([claim]) => claim);
}
