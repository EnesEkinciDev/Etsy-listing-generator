/**
 * İlan kayıt tipleri (etsy_listings / listing_versions).
 * Etsy API bağlı değilken ilanlar LOCAL_DRAFT kalır; sistem yayın yapmış gibi davranmaz.
 */
import type { GallerySlotPlan } from "./gallery";
import type { ListingIssue } from "./listing-engine";

export const LISTING_STATES = ["LOCAL_DRAFT", "ETSY_DRAFT", "ACTIVE", "INACTIVE"] as const;
export type ListingState = (typeof LISTING_STATES)[number];

export const LISTING_VERSION_STATUSES = ["DRAFT", "VALIDATED", "APPROVED"] as const;
export type ListingVersionStatus = (typeof LISTING_VERSION_STATUSES)[number];
export const LISTING_VERSION_STATUS_LABELS: Record<ListingVersionStatus, string> = {
  DRAFT: "Taslak",
  VALIDATED: "Doğrulandı",
  APPROVED: "Onaylandı (export'a hazır)",
};

export interface EtsyListing {
  id: string;
  productId: string;
  etsyListingId: string | null;
  state: ListingState;
  currentVersion: number;
  publishedAt: string | null;
  publishedBy: string | null;
  createdAt: string;
}

export interface ListingVersion {
  id: string;
  listingId: string;
  version: number;
  designVersion: number;
  title: string;
  description: string;
  primaryKeyword: string | null;
  secondaryKeywords: string[];
  tags: string[];
  attributes: Record<string, string>;
  altTexts: string[];
  galleryPlan: GallerySlotPlan[];
  validationReport: { valid: boolean; issues: ListingIssue[]; checkedAt: string } | Record<string, never>;
  status: ListingVersionStatus;
  category: string | null;
  variations: string[];
  pinterest: { title: string; description: string }[];
  seoStrategy: string[];
  differentiation: string[];
  personalization: string | null;
  generator: string;
  approvedAt: string | null;
  createdAt: string;
}
