import { connectToDatabase } from "@/lib/mongodb";
import { normalizeBatch, normalizeDrugText } from "@/lib/normalize";
import {
  ManufacturerRiskScore,
  PharmacyInventory,
  RegulatoryAlert,
  type ManufacturerRiskScore as ManufacturerRiskScoreRecord,
  type PharmacyInventory as PharmacyInventoryRecord,
  type RegulatoryAlert as RegulatoryAlertRecord,
} from "@/models";

export type InventoryAuditMode = "STORE_INVENTORY" | "INCOMING_GRN";
export type InventoryMatchTier =
  | "CONFIRMED"
  | "PROBABLE"
  | "POSSIBLE";

export interface InventoryAuditRow extends PharmacyInventoryRecord {
  _id?: string;
}

export interface InventoryAuditHit {
  row: InventoryAuditRow;
  alert: (RegulatoryAlertRecord & { _id: string }) | null;
  tier: InventoryMatchTier;
  reason: string;
  coldChainInspection: boolean;
  nearExpiry: boolean;
  quarantinedQty: number;
  recoverableValuePkr: number;
}

export interface SubstituteRecommendation {
  inventory: InventoryAuditRow;
  reliabilityScore: number;
  marginPkr: number;
}

export interface InventoryAuditResult {
  mode: InventoryAuditMode;
  summary: {
    rowsAudited: number;
    confirmed: number;
    probable: number;
    possible: number;
    clean: number;
  };
  categorized: {
    confirmed: InventoryAuditHit[];
    probable: InventoryAuditHit[];
    possible: InventoryAuditHit[];
    clean: InventoryAuditRow[];
  };
  substitutes: Array<{
    inventoryId: string;
    alertNo: string;
    recommendations: SubstituteRecommendation[];
  }>;
}

interface LoadedAuditData {
  alerts: Array<RegulatoryAlertRecord & { _id: string }>;
  scores: Map<string, ManufacturerRiskScoreRecord>;
  inventory: InventoryAuditRow[];
}

const SIMILARITY_THRESHOLD = 0.85;
const NEAR_EXPIRY_DAYS = 90;
const THERMAL_OR_DEGRADATION =
  /thermal|temperature|cold[\s-]?chain|storage|heat|degrad|dissolution|assay|potency|stability/i;

function compact(value: string): string {
  return normalizeDrugText(value).replace(/[^a-z0-9]/g, "");
}

function sameDrugText(left: string, right: string): boolean {
  const normalizedLeft = compact(left);
  return normalizedLeft.length > 0 && normalizedLeft === compact(right);
}

function jaroWinkler(left: string, right: string): number {
  if (left === right) return 1;
  if (left.length === 0 || right.length === 0) return 0;

  const matchDistance = Math.max(0, Math.floor(Math.max(left.length, right.length) / 2) - 1);
  const leftMatches = new Array<boolean>(left.length).fill(false);
  const rightMatches = new Array<boolean>(right.length).fill(false);
  let matches = 0;

  for (let i = 0; i < left.length; i += 1) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, right.length);
    for (let j = start; j < end; j += 1) {
      if (rightMatches[j] || left[i] !== right[j]) continue;
      leftMatches[i] = true;
      rightMatches[j] = true;
      matches += 1;
      break;
    }
  }
  if (matches === 0) return 0;

  let transpositions = 0;
  let rightIndex = 0;
  for (let i = 0; i < left.length; i += 1) {
    if (!leftMatches[i]) continue;
    while (!rightMatches[rightIndex]) rightIndex += 1;
    if (left[i] !== right[rightIndex]) transpositions += 1;
    rightIndex += 1;
  }

  const jaro =
    (matches / left.length +
      matches / right.length +
      (matches - transpositions / 2) / matches) /
    3;
  let prefix = 0;
  while (
    prefix < Math.min(4, left.length, right.length) &&
    left[prefix] === right[prefix]
  ) {
    prefix += 1;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

function soundex(value: string): string {
  const normalized = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (!normalized) return "";

  const codeFor: Record<string, string> = {
    B: "1", F: "1", P: "1", V: "1",
    C: "2", G: "2", J: "2", K: "2", Q: "2", S: "2", X: "2", Z: "2",
    D: "3", T: "3",
    L: "4",
    M: "5", N: "5",
    R: "6",
  };
  let code = normalized[0];
  let previous = codeFor[normalized[0]] ?? "";
  for (const character of normalized.slice(1)) {
    const digit = codeFor[character] ?? "";
    if (digit && digit !== previous) code += digit;
    previous = digit;
  }
  return `${code}${"000".slice(0, Math.max(0, 4 - code.length))}`.slice(0, 4);
}

function phoneticBrandMatch(left: string, right: string): boolean {
  const leftCode = soundex(left);
  return leftCode.length > 0 && leftCode === soundex(right);
}

function alertBatchMatches(
  row: InventoryAuditRow,
  alert: RegulatoryAlertRecord,
): boolean {
  const batch = normalizeBatch(row.batchNo);
  return batch.length > 0 && alert.batchNumbers.some(
    (alertBatch) => normalizeBatch(alertBatch) === batch,
  );
}

function isBlanketBan(alert: RegulatoryAlertRecord): boolean {
  return (
    alert.alertType === "UNREGISTERED_BANNED" ||
    alert.alertType === "SPURIOUS_FALSIFIED"
  );
}

function getDaysUntilExpiry(row: InventoryAuditRow, now: Date): number {
  return (new Date(row.expiryDate).getTime() - now.getTime()) / 86_400_000;
}

function toAuditRow(
  row: PharmacyInventoryRecord & { _id?: unknown },
): InventoryAuditRow {
  return {
    ...row,
    _id: row._id == null ? undefined : String(row._id),
    expiryDate: new Date(row.expiryDate),
  };
}

async function loadAuditData(
  rows: InventoryAuditRow[],
): Promise<LoadedAuditData> {
  await connectToDatabase();
  const [alertDocuments, scoreDocuments] = await Promise.all([
    RegulatoryAlert.find({}).lean(),
    ManufacturerRiskScore.find({}).lean(),
  ]);
  const storeIds = [...new Set(rows.map((row) => row.storeId).filter(Boolean))];
  const inventoryDocuments =
    storeIds.length > 0
      ? await PharmacyInventory.find({
          storeId: { $in: storeIds },
          quantityInStock: { $gt: 0 },
        }).lean()
      : [];
  const allInventory = new Map<string, InventoryAuditRow>();

  for (const document of inventoryDocuments) {
    const row = toAuditRow(document);
    allInventory.set(row._id ?? `${row.storeId}|${row.skuCode}|${row.batchNo}`, row);
  }
  for (const row of rows) {
    allInventory.set(row._id ?? `${row.storeId}|${row.skuCode}|${row.batchNo}`, row);
  }

  return {
    alerts: alertDocuments.map((alert) => ({
      ...alert,
      _id: String(alert._id),
    })) as Array<RegulatoryAlertRecord & { _id: string }>,
    scores: new Map(
      scoreDocuments.map((score) => [
        compact(score.manufacturerName),
        score as ManufacturerRiskScoreRecord,
      ]),
    ),
    inventory: [...allInventory.values()],
  };
}

function findAlertHit(
  row: InventoryAuditRow,
  alert: RegulatoryAlertRecord & { _id: string },
  now: Date,
): Omit<InventoryAuditHit, "row"> | null {
  const batchMatched = alertBatchMatches(row, alert);
  const brandMatched = sameDrugText(row.brandName, alert.brandName);
  const manufacturerMatched = sameDrugText(row.manufacturer, alert.manufacturer);
  const saltMatched = sameDrugText(row.genericSalt, alert.genericSalt);
  const strengthMatched = sameDrugText(row.dosageStrength, alert.dosageStrength);
  const exactIdentityMatched = brandMatched || manufacturerMatched;
  const daysUntilExpiry = getDaysUntilExpiry(row, now);
  const nearExpiry = Number.isFinite(daysUntilExpiry) && daysUntilExpiry <= NEAR_EXPIRY_DAYS;
  const thermalAlert =
    alert.alertType === "BATCH_RECALL" &&
    THERMAL_OR_DEGRADATION.test(alert.failureRootCause);

  if (
    alert.alertType === "BATCH_RECALL" &&
    batchMatched &&
    exactIdentityMatched
  ) {
    return {
      alert,
      tier: "CONFIRMED",
      reason: "Exact normalized batch match and matching brand or manufacturer.",
      coldChainInspection: false,
      nearExpiry,
      quarantinedQty: row.quantityInStock,
      recoverableValuePkr: row.quantityInStock * row.unitPurchasePricePkr,
    };
  }

  if (
    isBlanketBan(alert) &&
    brandMatched &&
    manufacturerMatched
  ) {
    return {
      alert,
      tier: "CONFIRMED",
      reason: "Brand and manufacturer match an alert that bans all batches.",
      coldChainInspection: false,
      nearExpiry,
      quarantinedQty: row.quantityInStock,
      recoverableValuePkr: row.quantityInStock * row.unitPurchasePricePkr,
    };
  }

  const brandSimilarity = jaroWinkler(compact(row.brandName), compact(alert.brandName));
  if (
    brandSimilarity >= SIMILARITY_THRESHOLD &&
    saltMatched &&
    strengthMatched &&
    (!normalizeBatch(row.batchNo) || !batchMatched)
  ) {
    return {
      alert,
      tier: "PROBABLE",
      reason: `Brand similarity ${brandSimilarity.toFixed(2)} with matching generic salt and strength.`,
      coldChainInspection: false,
      nearExpiry,
      quarantinedQty: row.quantityInStock,
      recoverableValuePkr: row.quantityInStock * row.unitPurchasePricePkr,
    };
  }

  if (
    thermalAlert &&
    saltMatched &&
    manufacturerMatched &&
    !batchMatched
  ) {
    return {
      alert,
      tier: "POSSIBLE",
      reason: "Same generic and manufacturer as a degradation-related batch alert; inspect storage/cold chain.",
      coldChainInspection: true,
      nearExpiry,
      quarantinedQty: 0,
      recoverableValuePkr: 0,
    };
  }

  if (
    brandSimilarity < SIMILARITY_THRESHOLD &&
    phoneticBrandMatch(row.brandName, alert.brandName)
  ) {
    return {
      alert,
      tier: "POSSIBLE",
      reason: "Brand has the same Soundex phonetic code as an alerted brand; verify packaging.",
      coldChainInspection: false,
      nearExpiry,
      quarantinedQty: 0,
      recoverableValuePkr: 0,
    };
  }

  return null;
}

function compareHits(left: InventoryAuditHit, right: InventoryAuditHit): number {
  const rank = { CONFIRMED: 0, PROBABLE: 1, POSSIBLE: 2 };
  return rank[left.tier] - rank[right.tier];
}

function findSubstitutes(
  source: InventoryAuditRow,
  alerts: LoadedAuditData["alerts"],
  scores: LoadedAuditData["scores"],
  inventory: InventoryAuditRow[],
  now: Date,
): SubstituteRecommendation[] {
  const candidates = new Map<string, SubstituteRecommendation>();
  const sourceStoreId = source.storeId;

  for (const candidate of inventory) {
    if (
      candidate.storeId !== sourceStoreId ||
      candidate.quantityInStock <= 0 ||
      getDaysUntilExpiry(candidate, now) <= NEAR_EXPIRY_DAYS ||
      !sameDrugText(candidate.genericSalt, source.genericSalt) ||
      !sameDrugText(candidate.dosageStrength, source.dosageStrength) ||
      (candidate._id && candidate._id === source._id) ||
      (candidate.skuCode === source.skuCode && normalizeBatch(candidate.batchNo) === normalizeBatch(source.batchNo))
    ) {
      continue;
    }

    const hasRecallFlag = alerts.some((alert) => {
      const hit = findAlertHit(candidate, alert, now);
      return hit?.tier === "CONFIRMED" || hit?.tier === "PROBABLE";
    });
    if (hasRecallFlag) continue;

    const key = candidate._id ?? `${candidate.storeId}|${candidate.skuCode}|${candidate.batchNo}`;
    const score = scores.get(compact(candidate.manufacturer));
    candidates.set(key, {
      inventory: candidate,
      reliabilityScore: score?.reliabilityScore ?? 50,
      marginPkr: candidate.unitMrpPkr - candidate.unitPurchasePricePkr,
    });
  }

  return [...candidates.values()]
    .sort(
      (left, right) =>
        right.reliabilityScore - left.reliabilityScore ||
        right.marginPkr - left.marginPkr,
    )
    .slice(0, 5);
}

export async function runInventoryAudit(
  rows: InventoryAuditRow[],
  mode: InventoryAuditMode,
): Promise<InventoryAuditResult> {
  if (!Array.isArray(rows)) {
    throw new TypeError("Inventory audit rows must be an array");
  }
  const now = new Date();
  const data = await loadAuditData(rows);
  const categorized: InventoryAuditResult["categorized"] = {
    confirmed: [],
    probable: [],
    possible: [],
    clean: [],
  };
  const substituteMap = new Map<
    string,
    InventoryAuditResult["substitutes"][number]
  >();

  for (const row of rows) {
    const rowHits: InventoryAuditHit[] = data.alerts
      .map((alert) => findAlertHit(row, alert, now))
      .filter((hit): hit is Omit<InventoryAuditHit, "row"> => hit !== null)
      .map((hit) => ({ ...hit, row }))
      .sort(compareHits);

    const daysUntilExpiry = getDaysUntilExpiry(row, now);
    const nearExpiry =
      Number.isFinite(daysUntilExpiry) && daysUntilExpiry <= NEAR_EXPIRY_DAYS;
    if (rowHits.length === 0 && nearExpiry) {
      rowHits.push({
        row,
        alert: null,
        tier: "POSSIBLE",
        reason: `Near-expiry stock (${Math.max(0, Math.floor(daysUntilExpiry))} days remaining); review return window.`,
        coldChainInspection: false,
        nearExpiry: true,
        quarantinedQty: 0,
        recoverableValuePkr: 0,
      });
    }

    if (rowHits.length === 0) {
      categorized.clean.push(row);
      continue;
    }

    for (const hit of rowHits) {
      categorized[
        hit.tier === "CONFIRMED"
          ? "confirmed"
          : hit.tier === "PROBABLE"
            ? "probable"
            : "possible"
      ].push(hit);

      if (
        hit.alert &&
        (hit.tier === "CONFIRMED" || hit.tier === "PROBABLE")
      ) {
        const key = `${row._id ?? `${row.storeId}|${row.skuCode}|${row.batchNo}`}|${hit.alert._id}`;
        substituteMap.set(key, {
          inventoryId: row._id ?? `${row.storeId}|${row.skuCode}|${row.batchNo}`,
          alertNo: hit.alert.alertNo,
          recommendations: findSubstitutes(
            row,
            data.alerts,
            data.scores,
            data.inventory,
            now,
          ),
        });
      }
    }
  }

  return {
    mode,
    summary: {
      rowsAudited: rows.length,
      confirmed: categorized.confirmed.length,
      probable: categorized.probable.length,
      possible: categorized.possible.length,
      clean: categorized.clean.length,
    },
    categorized,
    substitutes: [...substituteMap.values()],
  };
}
