import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { QuarantineLog } from "@/models";

type QuarantineDocumentRecord = QuarantineLog & {
  _id: string;
};

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 44;
const BLACK = rgb(0.1, 0.12, 0.15);
const RED = rgb(0.72, 0.08, 0.08);
const LIGHT_GRAY = rgb(0.94, 0.95, 0.96);

function printable(value: unknown): string {
  if (value == null) return "N/A";
  return String(value)
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim() || "N/A";
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const words = printable(text).split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawText(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  font: PDFFont,
  size = 9,
  color = BLACK,
) {
  page.drawText(printable(text), { x, y, font, size, color });
}

function drawWrapped(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  font: PDFFont,
  size = 9,
  lineHeight = 12,
): number {
  let currentY = y;
  for (const line of wrapText(text, font, size, maxWidth)) {
    drawText(page, line, x, currentY, font, size);
    currentY -= lineHeight;
  }
  return currentY;
}

function drawCell(
  page: PDFPage,
  text: string,
  x: number,
  y: number,
  width: number,
  font: PDFFont,
  size = 8,
) {
  const lines = wrapText(text, font, size, width - 8).slice(0, 2);
  lines.forEach((line, index) =>
    drawText(page, line, x + 4, y - 14 - index * 10, font, size),
  );
}

function formatPkr(amount: number): string {
  return amount.toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export async function createDebitNotePdf(
  records: QuarantineDocumentRecord[],
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const supplierNames = [...new Set(records.map((record) => record.supplierDistributor))];
  const invoiceNumbers = [...new Set(records.map((record) => record.purchaseInvoiceNo))];
  const storeIds = [...new Set(records.map((record) => record.storeId))];
  const distributor = supplierNames.length === 1 ? supplierNames[0] : "Multiple distributors";
  const invoice = invoiceNumbers.length === 1 ? invoiceNumbers[0] : "Multiple invoices";
  const storeId = storeIds.length === 1 ? storeIds[0] : "Multiple stores";

  const pageOne = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;
  drawText(pageOne, "SUPPLIER RECALL RETURN & DEBIT NOTE", MARGIN, y, bold, 16);
  y -= 28;
  drawText(pageOne, `Store: ${storeId}`, MARGIN, y, regular, 10);
  drawText(pageOne, `Date: ${new Date().toISOString().slice(0, 10)}`, 430, y, regular, 9);
  y -= 17;
  drawText(pageOne, `Distributor / Supplier: ${distributor}`, MARGIN, y, regular, 10);
  y -= 17;
  drawText(pageOne, `Purchase invoice reference(s): ${invoice}`, MARGIN, y, regular, 10);
  y -= 27;
  y = drawWrapped(
    pageOne,
    "Subject: Return of goods identified against regulatory recall / safety alert and request for supplier credit.",
    MARGIN,
    y,
    PAGE_WIDTH - MARGIN * 2,
    regular,
    9,
  );
  y -= 10;

  const columns = [
    { title: "Brand", width: 82 },
    { title: "Batch No.", width: 73 },
    { title: "Alert No.", width: 92 },
    { title: "Qty", width: 36 },
    { title: "Unit Cost PKR", width: 82 },
    { title: "Claim Total PKR", width: 115 },
  ];
  const tableWidth = columns.reduce((total, column) => total + column.width, 0);
  const tableX = MARGIN;
  const headerHeight = 25;
  pageOne.drawRectangle({
    x: tableX,
    y: y - headerHeight + 5,
    width: tableWidth,
    height: headerHeight,
    color: LIGHT_GRAY,
  });
  let x = tableX;
  for (const column of columns) {
    drawCell(pageOne, column.title, x, y, column.width, bold, 8);
    x += column.width;
  }
  y -= headerHeight + 2;

  let total = 0;
  const maxRows = Math.max(1, Math.min(records.length, Math.floor((y - 190) / 34)));
  for (const record of records.slice(0, maxRows)) {
    const claimTotal = record.quarantinedQty * record.unitPurchasePricePkr;
    total += claimTotal;
    const values = [
      record.brandName,
      record.batchNo,
      record.alertNo,
      String(record.quarantinedQty),
      formatPkr(record.unitPurchasePricePkr),
      formatPkr(claimTotal),
    ];
    let cellX = tableX;
    values.forEach((value, index) => {
      drawCell(pageOne, value, cellX, y, columns[index].width, regular, 7.5);
      cellX += columns[index].width;
    });
    pageOne.drawLine({
      start: { x: tableX, y: y - 25 },
      end: { x: tableX + tableWidth, y: y - 25 },
      thickness: 0.5,
      color: LIGHT_GRAY,
    });
    y -= 34;
  }
  if (records.length > maxRows) {
    drawText(pageOne, `Additional ${records.length - maxRows} items omitted; use the associated quarantine records for the complete itemization.`, MARGIN, y, regular, 8);
    y -= 18;
  }

  total = records.reduce(
    (sum, record) => sum + record.quarantinedQty * record.unitPurchasePricePkr,
    0,
  );
  y -= 12;
  drawText(pageOne, `TOTAL RECOVERABLE: PKR ${formatPkr(total)}`, MARGIN, y, bold, 12);
  y -= 35;
  y = drawWrapped(
    pageOne,
    "Please acknowledge receipt of the returned and isolated goods and issue a credit note or settle the above recoverable amount within 14 days of receipt of this notice. This claim is subject to supplier verification, applicable return terms, and supporting invoices.",
    MARGIN,
    y,
    PAGE_WIDTH - MARGIN * 2,
    regular,
    9,
    13,
  );
  y -= 28;
  drawText(pageOne, "Authorized store representative: ______________________________", MARGIN, y, regular, 9);
  y -= 25;
  drawText(pageOne, "Supplier acknowledgment / received by: ________________________", MARGIN, y, regular, 9);
  y -= 22;
  drawText(pageOne, "Date / stamp: _________________________________________________", MARGIN, y, regular, 9);

  const pageTwo = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  pageTwo.drawRectangle({
    x: 28,
    y: 28,
    width: PAGE_WIDTH - 56,
    height: PAGE_HEIGHT - 56,
    borderColor: RED,
    borderWidth: 5,
  });
  pageTwo.drawRectangle({
    x: 42,
    y: PAGE_HEIGHT - 175,
    width: PAGE_WIDTH - 84,
    height: 110,
    color: RED,
  });
  drawText(
    pageTwo,
    "DO NOT DISPENSE - QUARANTINED UNDER DRAP RECALL",
    66,
    PAGE_HEIGHT - 116,
    bold,
    15,
    rgb(1, 1, 1),
  );
  drawText(pageTwo, "RED QUARANTINE BIN TAG", 100, PAGE_HEIGHT - 220, bold, 23, RED);

  const isolatedDate =
    records
      .map((record) => new Date(record.createdAt))
      .filter((date) => !Number.isNaN(date.getTime()))
      .sort((left, right) => left.getTime() - right.getTime())[0] ?? new Date();
  const rows = [
    ["Store", storeId],
    ["Distributor", distributor],
    ["Purchase invoice", invoice],
    ["Isolation date", isolatedDate.toISOString().slice(0, 10)],
    ["Alert reference(s)", [...new Set(records.map((record) => record.alertNo))].join(", ")],
    ["Items / batches", String(records.length)],
  ];
  let tagY = PAGE_HEIGHT - 285;
  for (const [label, value] of rows) {
    drawText(pageTwo, `${label}:`, 78, tagY, bold, 12);
    tagY = drawWrapped(pageTwo, value, 220, tagY, 320, regular, 11, 14) - 13;
  }
  tagY -= 5;
  drawWrapped(
    pageTwo,
    "Keep physically segregated from saleable stock. Record any movement. Do not release until the alert and batch status have been verified by the responsible pharmacist.",
    78,
    tagY,
    PAGE_WIDTH - 156,
    bold,
    11,
    16,
  );

  return pdf.save();
}

export async function createComplianceCertificatePdf(input: {
  latestSyncAt: Date | null;
  alertsScreened: number;
  quarantinedBatchCount: number;
  acknowledgedCount: number;
  unacknowledgedCount: number;
  lastAcknowledgedAt: Date | null;
  currentShopFloorStatus: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let y = PAGE_HEIGHT - 70;
  drawText(page, "RECALL DUE-DILIGENCE & STORE COMPLIANCE CERTIFICATE", 48, y, bold, 15);
  y -= 28;
  drawText(page, "Operational record under the DRAP Act 2012 framework", 48, y, regular, 10);
  y -= 18;
  drawText(page, `Generated: ${new Date().toISOString()}`, 48, y, regular, 9);
  y -= 40;
  drawText(page, "SCREENING AND ISOLATION SUMMARY", 48, y, bold, 11);
  y -= 22;

  const entries = [
    ["Latest alert synchronization", input.latestSyncAt?.toISOString() ?? "No sync timestamp recorded"],
    ["Regulatory alerts screened", String(input.alertsScreened)],
    ["Quarantined batch records isolated", String(input.quarantinedBatchCount)],
    ["Staff acknowledgments recorded", String(input.acknowledgedCount)],
    ["Quarantine records awaiting acknowledgment", String(input.unacknowledgedCount)],
    ["Most recent staff acknowledgment", input.lastAcknowledgedAt?.toISOString() ?? "None recorded"],
    ["Current shop-floor status", input.currentShopFloorStatus],
  ];
  for (const [label, value] of entries) {
    drawText(page, label, 52, y, bold, 9);
    y = drawWrapped(page, value, 250, y, 305, regular, 9, 12) - 12;
  }

  y -= 12;
  drawWrapped(
    page,
    "This certificate records the regulatory alerts available in the system and quarantine acknowledgment state at the time generated. It is an operational due-diligence summary, not a DRAP-issued certificate, inspection pass, legal opinion, or guarantee that all stock is compliant. Verify source notices and physical stock during inspection.",
    52,
    y,
    PAGE_WIDTH - 104,
    regular,
    9,
    13,
  );

  y = 110;
  drawText(page, "Prepared by: ______________________________", 52, y, regular, 9);
  drawText(page, "Responsible pharmacist: ____________________", 52, y - 22, regular, 9);
  drawText(page, "Inspector remarks: _________________________", 52, y - 44, regular, 9);
  drawText(page, "Date / signature: __________________________", 52, y - 66, regular, 9);
  return pdf.save();
}
