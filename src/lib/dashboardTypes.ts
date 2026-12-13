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

export interface DashboardAlert {
  _id: string;
  alertNo: string;
  source: RegulatorySource;
  publishDate: string;
  alertType: RegulatoryAlertType;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  batchNumbers: string[];
  defectClass: string;
  failureRootCause: string;
  visualMarkers: string[];
  sourceUrl: string;
  pdfUrl: string | null;
  simulated?: boolean;
}

export interface DashboardMarketplaceHit {
  _id: string;
  alertId: string;
  alertNo: string;
  platform: string;
  listingTitle: string;
  sellerName: string;
  listedPricePkr: number;
  listingUrl: string;
  matchTier: "CONFIRMED" | "PROBABLE" | "POSSIBLE";
  confidenceScore: number;
  evidenceSnapshot: string;
  scrapedAt: string;
  simulated: boolean;
}

export interface DashboardRiskScore {
  manufacturerName: string;
  totalRecalls12m: number;
  substandardCount: number;
  spuriousCount: number;
  reliabilityScore: number;
  lastIncidentDate: string;
}

export interface DashboardSubstitute {
  inventory: {
    _id?: string;
    storeId: string;
    skuCode: string;
    brandName: string;
    genericSalt: string;
    dosageStrength: string;
    manufacturer: string;
    batchNo: string;
    expiryDate: string;
    quantityInStock: number;
    unitPurchasePricePkr: number;
    unitMrpPkr: number;
    supplierDistributor: string;
    purchaseInvoiceNo: string;
  };
  reliabilityScore: number;
  marginPkr: number;
}

export interface DashboardRadarOpportunity {
  alertNo: string;
  source: RegulatorySource;
  publishDate: string;
  alertType: RegulatoryAlertType;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  affectedStockUnits: number;
  affectedSkuCount: number;
  urgency: "HIGH" | "MEDIUM";
  recommendedSubstitutes: DashboardSubstitute[];
}
