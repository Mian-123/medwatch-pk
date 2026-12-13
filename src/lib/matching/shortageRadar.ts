import { connectToDatabase } from "@/lib/mongodb";
import {
  ManufacturerRiskScore,
  PharmacyInventory,
  RegulatoryAlert,
  type PharmacyInventory as PharmacyInventoryRecord,
  type RegulatoryAlert as RegulatoryAlertRecord,
} from "@/models";
import {
  runInventoryAudit,
  type InventoryAuditRow,
  type SubstituteRecommendation,
} from "@/lib/matching/engine";

export interface ShortageRadarOpportunity {
  alertNo: string;
  source: RegulatoryAlertRecord["source"];
  publishDate: Date;
  alertType: RegulatoryAlertRecord["alertType"];
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  affectedStockUnits: number;
  affectedSkuCount: number;
  urgency: "HIGH" | "MEDIUM";
  recommendedSubstitutes: SubstituteRecommendation[];
}

export async function getShortageRadarOpportunities(
  limit = 20,
): Promise<ShortageRadarOpportunity[]> {
  await connectToDatabase();
  const [alerts, documents] = await Promise.all([
    RegulatoryAlert.find({
      alertType: { $in: ["BATCH_RECALL", "UNREGISTERED_BANNED", "SPURIOUS_FALSIFIED"] },
    })
      .sort({ publishDate: -1 })
      .lean(),
    PharmacyInventory.find({ quantityInStock: { $gt: 0 } }).lean(),
  ]);
  const rows = toInventoryAuditRows(documents);
  const audit = await runInventoryAudit(rows, "STORE_INVENTORY");
  const scores = await ManufacturerRiskScore.find({})
    .sort({ reliabilityScore: -1, totalRecalls12m: 1 })
    .lean();
  const scoreByManufacturer = new Map(
    scores.map((score) => [score.manufacturerName.toLowerCase(), score.reliabilityScore]),
  );
  const substituteByAlertNo = new Map<string, SubstituteRecommendation[]>();

  for (const tierHits of [
    audit.categorized.confirmed,
    audit.categorized.probable,
  ]) {
    for (const hit of tierHits) {
      if (!hit.alert) continue;
      const current = substituteByAlertNo.get(hit.alert.alertNo) ?? [];
      current.push(...(audit.substitutes.find((item) =>
        item.inventoryId === (hit.row._id ?? `${hit.row.storeId}|${hit.row.skuCode}|${hit.row.batchNo}`) &&
        item.alertNo === hit.alert?.alertNo,
      )?.recommendations ?? []));
      substituteByAlertNo.set(hit.alert.alertNo, current);
    }
  }

  const opportunities = alerts.map((alert) => {
    const alertId = String(alert._id);
    const impacted = [
      ...audit.categorized.confirmed,
      ...audit.categorized.probable,
    ].filter((hit) => hit.alert?._id === alertId);
    const affectedStockUnits = impacted.reduce(
      (total, hit) => total + hit.row.quantityInStock,
      0,
    );
    const rankedSubstitutes = new Map<string, SubstituteRecommendation>();
    for (const substitute of substituteByAlertNo.get(alert.alertNo) ?? []) {
      const key =
        substitute.inventory._id ??
        `${substitute.inventory.storeId}|${substitute.inventory.skuCode}|${substitute.inventory.batchNo}`;
      const current = rankedSubstitutes.get(key);
      if (
        !current ||
        substitute.reliabilityScore > current.reliabilityScore ||
        (substitute.reliabilityScore === current.reliabilityScore &&
          substitute.marginPkr > current.marginPkr)
      ) {
        rankedSubstitutes.set(key, substitute);
      }
    }

    return {
      alertNo: alert.alertNo,
      source: alert.source,
      publishDate: alert.publishDate,
      alertType: alert.alertType,
      brandName: alert.brandName,
      genericSalt: alert.genericSalt,
      dosageStrength: alert.dosageStrength,
      manufacturer: alert.manufacturer,
      affectedStockUnits,
      affectedSkuCount: new Set(impacted.map((hit) => hit.row.skuCode)).size,
      urgency: affectedStockUnits >= 20 ? "HIGH" as const : "MEDIUM" as const,
      recommendedSubstitutes: [...rankedSubstitutes.values()]
        .sort(
          (left, right) =>
            right.reliabilityScore - left.reliabilityScore ||
            right.marginPkr - left.marginPkr,
        )
        .slice(0, 5),
    };
  });

  return opportunities
    .filter((opportunity) => opportunity.affectedStockUnits > 0)
    .sort(
      (left, right) =>
        (right.urgency === "HIGH" ? 1 : 0) -
          (left.urgency === "HIGH" ? 1 : 0) ||
        right.affectedStockUnits - left.affectedStockUnits ||
        (scoreByManufacturer.get(left.manufacturer.toLowerCase()) ?? 50) -
          (scoreByManufacturer.get(right.manufacturer.toLowerCase()) ?? 50) ||
        right.publishDate.getTime() - left.publishDate.getTime(),
    )
    .slice(0, Math.max(1, limit));
}

export function toInventoryAuditRows(
  documents: Array<PharmacyInventoryRecord & { _id?: unknown }>,
): InventoryAuditRow[] {
  return documents.map((document) => ({
    ...document,
    _id: document._id == null ? undefined : String(document._id),
    expiryDate: new Date(document.expiryDate),
  }));
}
