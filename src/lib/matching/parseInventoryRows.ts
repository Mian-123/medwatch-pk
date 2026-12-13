import Papa from "papaparse";
import type { InventoryAuditRow } from "@/lib/matching/engine";

type RawInventoryRow = Record<string, unknown>;

const REQUIRED_STRING_FIELDS = [
  "storeId",
  "skuCode",
  "brandName",
  "genericSalt",
  "dosageStrength",
  "manufacturer",
  "batchNo",
  "supplierDistributor",
  "purchaseInvoiceNo",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseNumeric(value: unknown, field: string, rowNumber: number): number {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.replace(/,/g, "").trim())
        : Number.NaN;
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`Row ${rowNumber}: ${field} must be a non-negative number.`);
  }
  return parsed;
}

function normalizeRawRow(
  input: RawInventoryRow,
  rowNumber: number,
): InventoryAuditRow {
  const row: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    row[key.trim()] = typeof value === "string" ? value.trim() : value;
  }

  for (const field of REQUIRED_STRING_FIELDS) {
    if (typeof row[field] !== "string" || row[field].length === 0) {
      throw new Error(`Row ${rowNumber}: ${field} is required.`);
    }
  }

  const expiryDate = new Date(String(row.expiryDate ?? ""));
  if (Number.isNaN(expiryDate.getTime())) {
    throw new Error(`Row ${rowNumber}: expiryDate must be a valid date.`);
  }

  const normalized: InventoryAuditRow = {
    storeId: row.storeId as string,
    skuCode: row.skuCode as string,
    brandName: row.brandName as string,
    genericSalt: row.genericSalt as string,
    dosageStrength: row.dosageStrength as string,
    manufacturer: row.manufacturer as string,
    batchNo: row.batchNo as string,
    expiryDate,
    quantityInStock: parseNumeric(row.quantityInStock, "quantityInStock", rowNumber),
    unitPurchasePricePkr: parseNumeric(
      row.unitPurchasePricePkr,
      "unitPurchasePricePkr",
      rowNumber,
    ),
    unitMrpPkr: parseNumeric(row.unitMrpPkr, "unitMrpPkr", rowNumber),
    supplierDistributor: row.supplierDistributor as string,
    purchaseInvoiceNo: row.purchaseInvoiceNo as string,
  };
  if (row._id !== undefined && row._id !== "") {
    if (typeof row._id !== "string") {
      throw new Error(`Row ${rowNumber}: _id must be a string when provided.`);
    }
    normalized._id = row._id;
  }
  return normalized;
}

export function parseInventoryJsonRows(value: unknown): InventoryAuditRow[] {
  const rows = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.rows)
      ? value.rows
      : null;
  if (!rows || rows.length === 0) {
    throw new Error("Provide a non-empty rows array.");
  }
  return rows.map((row, index) => {
    if (!isRecord(row)) {
      throw new Error(`Row ${index + 1} must be a JSON object.`);
    }
    return normalizeRawRow(row, index + 1);
  });
}

export function parseInventoryCsv(csv: string): InventoryAuditRow[] {
  const parsed = Papa.parse<RawInventoryRow>(csv, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.trim(),
  });
  if (parsed.errors.length > 0) {
    const error = parsed.errors[0];
    throw new Error(`CSV parsing failed at row ${error.row ?? "unknown"}: ${error.message}`);
  }
  if (!parsed.meta.fields?.length) {
    throw new Error("CSV must include a header row.");
  }
  if (parsed.data.length === 0) {
    throw new Error("CSV must include at least one inventory row.");
  }
  return parsed.data.map((row, index) => normalizeRawRow(row, index + 2));
}
