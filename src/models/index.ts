import mongoose, { type Model, type Types } from "mongoose";

export type RegulatorySource =
  | "DRAP"
  | "DTL_PUNJAB"
  | "US_FDA"
  | "UK_MHRA"
  | "SFDA";

export type RegulatoryAlertType =
  | "BATCH_RECALL"
  | "UNREGISTERED_BANNED"
  | "SPURIOUS_FALSIFIED"
  | "COLD_CHAIN_ADVISORY";

export type DefectClass =
  | "SUBSTANDARD"
  | "SPURIOUS"
  | "UNREGISTERED"
  | "CONTAMINATION"
  | "PACKAGING_DEFECT";

export interface RegulatoryAlert {
  alertNo: string;
  source: RegulatorySource;
  publishDate: Date;
  alertType: RegulatoryAlertType;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  batchNumbers: string[];
  defectClass: DefectClass;
  failureRootCause: string;
  visualMarkers: string[];
  sourceUrl: string;
  pdfUrl: string | null;
  rawText: string;
  createdAt: Date;
  simulated?: boolean;
}

export interface ManufacturerRiskScore {
  manufacturerName: string;
  totalRecalls12m: number;
  substandardCount: number;
  spuriousCount: number;
  reliabilityScore: number;
  lastIncidentDate: Date;
}

export interface PharmacyInventory {
  storeId: string;
  skuCode: string;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  batchNo: string;
  expiryDate: Date;
  quantityInStock: number;
  unitPurchasePricePkr: number;
  unitMrpPkr: number;
  supplierDistributor: string;
  purchaseInvoiceNo: string;
}

export type MatchTier =
  | "CONFIRMED_BATCH"
  | "PROBABLE_BRAND_MFG"
  | "POSSIBLE_LOOKALIKE";

export type QuarantineStatus =
  | "FLAGGED"
  | "QUARANTINED"
  | "DEBIT_NOTE_SENT"
  | "CREDITED";

export interface QuarantineLog {
  storeId: string;
  inventoryId: Types.ObjectId | string;
  alertId: Types.ObjectId | string;
  alertNo: string;
  brandName: string;
  batchNo: string;
  supplierDistributor: string;
  purchaseInvoiceNo: string;
  unitPurchasePricePkr: number;
  matchTier: MatchTier;
  quarantinedQty: number;
  recoverableValuePkr: number;
  status: QuarantineStatus;
  acknowledgedBy: string | null;
  acknowledgedAt: Date | null;
  createdAt: Date;
}

export type MarketplaceMatchTier = "CONFIRMED" | "PROBABLE" | "POSSIBLE";

export interface MarketplaceHit {
  alertId: string;
  alertNo: string;
  platform: string;
  listingTitle: string;
  sellerName: string;
  listedPricePkr: number;
  listingUrl: string;
  matchTier: MarketplaceMatchTier;
  confidenceScore: number;
  evidenceSnapshot: string;
  scrapedAt: Date;
  simulated?: boolean;
}

const regulatoryAlertSchema = new mongoose.Schema<RegulatoryAlert>({
  alertNo: { type: String, required: true, unique: true, trim: true },
  source: {
    type: String,
    required: true,
    enum: ["DRAP", "DTL_PUNJAB", "US_FDA", "UK_MHRA", "SFDA"],
  },
  publishDate: { type: Date, required: true },
  alertType: {
    type: String,
    required: true,
    enum: [
      "BATCH_RECALL",
      "UNREGISTERED_BANNED",
      "SPURIOUS_FALSIFIED",
      "COLD_CHAIN_ADVISORY",
    ],
  },
  brandName: { type: String, required: true, trim: true },
  genericSalt: { type: String, required: true, trim: true },
  dosageStrength: { type: String, required: true, trim: true },
  manufacturer: { type: String, required: true, trim: true },
  batchNumbers: { type: [String], default: [] },
  defectClass: {
    type: String,
    required: true,
    enum: [
      "SUBSTANDARD",
      "SPURIOUS",
      "UNREGISTERED",
      "CONTAMINATION",
      "PACKAGING_DEFECT",
    ],
  },
  failureRootCause: { type: String, required: true },
  visualMarkers: { type: [String], default: [] },
  sourceUrl: { type: String, required: true },
  pdfUrl: { type: String, default: null },
  rawText: { type: String, required: true },
  createdAt: { type: Date, required: true, default: Date.now },
  simulated: { type: Boolean, default: false },
});

const manufacturerRiskScoreSchema =
  new mongoose.Schema<ManufacturerRiskScore>({
    manufacturerName: { type: String, required: true, unique: true, trim: true },
    totalRecalls12m: { type: Number, required: true, min: 0 },
    substandardCount: { type: Number, required: true, min: 0 },
    spuriousCount: { type: Number, required: true, min: 0 },
    reliabilityScore: { type: Number, required: true, min: 0, max: 100 },
    lastIncidentDate: { type: Date, required: true },
  });

const pharmacyInventorySchema = new mongoose.Schema<PharmacyInventory>({
  storeId: { type: String, required: true, index: true, trim: true },
  skuCode: { type: String, required: true, trim: true },
  brandName: { type: String, required: true, trim: true },
  genericSalt: { type: String, required: true, trim: true },
  dosageStrength: { type: String, required: true, trim: true },
  manufacturer: { type: String, required: true, trim: true },
  batchNo: { type: String, required: true, trim: true },
  expiryDate: { type: Date, required: true },
  quantityInStock: { type: Number, required: true, min: 0 },
  unitPurchasePricePkr: { type: Number, required: true, min: 0 },
  unitMrpPkr: { type: Number, required: true, min: 0 },
  supplierDistributor: { type: String, required: true, trim: true },
  purchaseInvoiceNo: { type: String, required: true, trim: true },
});
pharmacyInventorySchema.index(
  { storeId: 1, skuCode: 1, batchNo: 1 },
  { unique: true },
);

const quarantineLogSchema = new mongoose.Schema<QuarantineLog>({
  storeId: { type: String, required: true, trim: true },
  inventoryId: { type: mongoose.Schema.Types.Mixed, required: true },
  alertId: { type: mongoose.Schema.Types.Mixed, required: true },
  alertNo: { type: String, required: true, trim: true },
  brandName: { type: String, required: true, trim: true },
  batchNo: { type: String, required: true, trim: true },
  supplierDistributor: { type: String, required: true, trim: true },
  purchaseInvoiceNo: { type: String, required: true, trim: true },
  unitPurchasePricePkr: { type: Number, required: true, min: 0 },
  matchTier: {
    type: String,
    required: true,
    enum: ["CONFIRMED_BATCH", "PROBABLE_BRAND_MFG", "POSSIBLE_LOOKALIKE"],
  },
  quarantinedQty: { type: Number, required: true, min: 0 },
  recoverableValuePkr: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    required: true,
    enum: ["FLAGGED", "QUARANTINED", "DEBIT_NOTE_SENT", "CREDITED"],
  },
  acknowledgedBy: { type: String, default: null },
  acknowledgedAt: { type: Date, default: null },
  createdAt: { type: Date, required: true, default: Date.now },
});

const marketplaceHitSchema = new mongoose.Schema<MarketplaceHit>({
  alertId: { type: String, required: true, trim: true },
  alertNo: { type: String, required: true, trim: true },
  platform: { type: String, required: true, trim: true },
  listingTitle: { type: String, required: true },
  sellerName: { type: String, required: true, trim: true },
  listedPricePkr: { type: Number, required: true, min: 0 },
  listingUrl: { type: String, required: true },
  matchTier: {
    type: String,
    required: true,
    enum: ["CONFIRMED", "PROBABLE", "POSSIBLE"],
  },
  confidenceScore: { type: Number, required: true, min: 0, max: 100 },
  evidenceSnapshot: { type: String, required: true },
  scrapedAt: { type: Date, required: true },
  simulated: { type: Boolean, default: false },
});

export const RegulatoryAlert =
  (mongoose.models.RegulatoryAlert as Model<RegulatoryAlert> | undefined) ??
  mongoose.model<RegulatoryAlert>("RegulatoryAlert", regulatoryAlertSchema);

export const ManufacturerRiskScore =
  (mongoose.models.ManufacturerRiskScore as
    | Model<ManufacturerRiskScore>
    | undefined) ??
  mongoose.model<ManufacturerRiskScore>(
    "ManufacturerRiskScore",
    manufacturerRiskScoreSchema,
  );

export const PharmacyInventory =
  (mongoose.models.PharmacyInventory as
    | Model<PharmacyInventory>
    | undefined) ??
  mongoose.model<PharmacyInventory>(
    "PharmacyInventory",
    pharmacyInventorySchema,
  );

export const QuarantineLog =
  (mongoose.models.QuarantineLog as Model<QuarantineLog> | undefined) ??
  mongoose.model<QuarantineLog>("QuarantineLog", quarantineLogSchema);

export const MarketplaceHit =
  (mongoose.models.MarketplaceHit as Model<MarketplaceHit> | undefined) ??
  mongoose.model<MarketplaceHit>("MarketplaceHit", marketplaceHitSchema);
