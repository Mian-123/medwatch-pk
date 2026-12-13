import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { parseInventoryCsv, parseInventoryJsonRows } from "@/lib/matching/parseInventoryRows";
import {
  runInventoryAudit,
  type InventoryAuditMode,
} from "@/lib/matching/engine";
import { QuarantineLog } from "@/models";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MODES: InventoryAuditMode[] = ["STORE_INVENTORY", "INCOMING_GRN"];

function parseMode(value: unknown): InventoryAuditMode {
  if (typeof value !== "string" || !MODES.includes(value as InventoryAuditMode)) {
    throw new Error('mode must be "STORE_INVENTORY" or "INCOMING_GRN".');
  }
  return value as InventoryAuditMode;
}

export async function POST(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
    let mode: InventoryAuditMode;
    let rows: ReturnType<typeof parseInventoryCsv>;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      mode = parseMode(formData.get("mode"));
      const file = formData.get("file");
      if (!(file instanceof File)) {
        throw new Error('Upload a CSV file using the "file" field.');
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return Response.json({ error: "CSV upload exceeds the 5 MB limit." }, { status: 413 });
      }
      rows = parseInventoryCsv(await file.text());
    } else if (contentType.includes("application/json")) {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_UPLOAD_BYTES) {
        return Response.json({ error: "JSON upload exceeds the 5 MB limit." }, { status: 413 });
      }
      const payload: unknown = JSON.parse(rawBody);
      if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
        throw new Error("JSON request body must be an object with mode and rows.");
      }
      const record = payload as Record<string, unknown>;
      mode = parseMode(record.mode);
      rows = parseInventoryJsonRows(record.rows);
    } else if (
      contentType.includes("text/csv") ||
      contentType.includes("application/csv")
    ) {
      const url = new URL(request.url);
      mode = parseMode(url.searchParams.get("mode"));
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_UPLOAD_BYTES) {
        return Response.json({ error: "CSV upload exceeds the 5 MB limit." }, { status: 413 });
      }
      rows = parseInventoryCsv(rawBody);
    } else {
      return Response.json(
        { error: "Use application/json, text/csv, or multipart/form-data." },
        { status: 415 },
      );
    }

    const audit = await runInventoryAudit(rows, mode);
    const quarantineOperations = [
      ...audit.categorized.confirmed.map((hit) => ({ hit, tier: "CONFIRMED_BATCH" as const })),
      ...audit.categorized.probable.map((hit) => ({ hit, tier: "PROBABLE_BRAND_MFG" as const })),
    ].map(({ hit, tier }) => {
      const inventoryId =
        hit.row._id ??
        (mode === "INCOMING_GRN"
          ? `grn:${hit.row.purchaseInvoiceNo}:${hit.row.skuCode}:${hit.row.batchNo}`
          : `${hit.row.storeId}:${hit.row.skuCode}:${hit.row.batchNo}`);
      const alertId = hit.alert?._id;
      const alert = hit.alert;
      if (!alertId || !alert) {
        throw new Error("A Tier 1 or Tier 2 match is missing its alert reference.");
      }
      return {
        updateOne: {
          filter: {
            storeId: hit.row.storeId,
            inventoryId,
            alertId,
          },
          update: {
            $set: {
              storeId: hit.row.storeId,
              inventoryId,
              alertId,
              alertNo: alert.alertNo,
              brandName: hit.row.brandName,
              batchNo: hit.row.batchNo,
              supplierDistributor: hit.row.supplierDistributor,
              purchaseInvoiceNo: hit.row.purchaseInvoiceNo,
              unitPurchasePricePkr: hit.row.unitPurchasePricePkr,
              matchTier: tier,
              quarantinedQty: hit.quarantinedQty,
              recoverableValuePkr: hit.recoverableValuePkr,
              status: "FLAGGED" as const,
              acknowledgedBy: null,
              acknowledgedAt: null,
            },
            $setOnInsert: { createdAt: new Date() },
          },
          upsert: true,
        },
      };
    });
    if (quarantineOperations.length > 0) {
      await QuarantineLog.bulkWrite(quarantineOperations);
    }

    const quarantineKeys = [
      ...audit.categorized.confirmed,
      ...audit.categorized.probable,
    ];
    const quarantineRecords =
      quarantineKeys.length > 0
        ? await QuarantineLog.find({
            $or: quarantineKeys.map((hit) => ({
              storeId: hit.row.storeId,
              alertNo: hit.alert?.alertNo,
              batchNo: hit.row.batchNo,
            })),
          })
            .select({ _id: 1, storeId: 1, alertNo: 1, batchNo: 1 })
            .lean()
        : [];
    const idByMatch = new Map(
      quarantineRecords.map((record) => [
        `${record.storeId}|${record.alertNo}|${record.batchNo}`,
        String(record._id),
      ]),
    );
    const addQuarantineIds = (hits: typeof audit.categorized.confirmed) =>
      hits.map((hit) => ({
        ...hit,
        quarantineId: hit.alert
          ? idByMatch.get(`${hit.row.storeId}|${hit.alert.alertNo}|${hit.row.batchNo}`)
          : undefined,
      }));

    return Response.json({
      ok: true,
      ...audit,
      categorized: {
        ...audit.categorized,
        confirmed: addQuarantineIds(audit.categorized.confirmed),
        probable: addQuarantineIds(audit.categorized.probable),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Inventory audit failed.";
    const isInputError =
      error instanceof SyntaxError ||
      /^(mode|Row |Provide |CSV |JSON |Upload |expiryDate|Use )/i.test(message);
    return Response.json(
      { error: isInputError ? message : "Inventory audit failed." },
      { status: isInputError ? 400 : 500 },
    );
  }
}
