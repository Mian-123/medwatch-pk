const DOSAGE_UNITS = "mcg|μg|mg|g|kg|ml|l|iu|units?";

export function normalizeBatch(val: string): string {
  return val.toUpperCase().trim().replace(/[^A-Z0-9]/g, "");
}

export function normalizeDrugText(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(new RegExp(`(\\d)\\s+(${DOSAGE_UNITS})\\b`, "gi"), "$1$2")
    .replace(new RegExp(`\\b(${DOSAGE_UNITS})\\s+(\\d)`, "gi"), "$1$2");
}
