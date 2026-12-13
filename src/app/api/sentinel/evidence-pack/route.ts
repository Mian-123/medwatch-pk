import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { authorizeIngestionRequest } from "@/lib/ingestionAuth";
import { connectToDatabase } from "@/lib/mongodb";
import { MarketplaceHit, RegulatoryAlert } from "@/models";

interface EvidenceRecord {
  alertNo: string;
  source: string;
  alertType: string;
  publishDate: string;
  sourceUrl: string;
  pdfUrl: string | null;
  officialVisualMarkers: string[];
  listing: {
    platform: string;
    title: string;
    sellerNameAsDisplayed: string;
    listedPricePkr: number;
    listingUrl: string;
    matchTier: string;
    confidenceScore: number;
    scrapedAt: string;
    simulated: boolean;
    evidenceSnapshot: string;
  };
}

function printable(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
}

function wrapText(
  text: string,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  fontSize: number,
  maxWidth: number,
): string[] {
  const words = printable(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function createEvidencePdf(records: EvidenceRecord[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 48;
  const pageWidth = 612;
  const pageHeight = 792;
  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const addPage = () => {
    page = pdf.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
  };
  const drawParagraph = (
    text: string,
    options: { size?: number; font?: typeof regular; gap?: number } = {},
  ) => {
    const size = options.size ?? 9;
    const font = options.font ?? regular;
    const lines = wrapText(text, font, size, pageWidth - margin * 2);
    for (const line of lines) {
      if (y < margin + size + 8) addPage();
      page.drawText(line, {
        x: margin,
        y,
        size,
        font,
        color: rgb(0.12, 0.16, 0.22),
      });
      y -= size + 4;
    }
    y -= options.gap ?? 4;
  };

  drawParagraph("DRAP FIELD-FORCE & PLATFORM TRUST-AND-SAFETY EVIDENCE PACK", {
    size: 15,
    font: bold,
    gap: 8,
  });
  drawParagraph(
    "Prepared from stored regulatory references and marketplace observations. This evidence pack records possible product-alert correlations for review; it does not determine product authenticity, legal status, or seller intent.",
    { size: 9, gap: 10 },
  );
  drawParagraph(`Generated at: ${new Date().toISOString()}`, { size: 8, gap: 10 });

  if (records.length === 0) {
    drawParagraph("No marketplace evidence records are currently available.");
  }

  for (const [index, record] of records.entries()) {
    if (y < 170) addPage();
    drawParagraph(`${index + 1}. Regulatory alert ${record.alertNo}`, {
      size: 12,
      font: bold,
      gap: 4,
    });
    drawParagraph(
      `Official reference: ${record.source} | ${record.alertType} | Published: ${record.publishDate}`,
      { size: 9 },
    );
    drawParagraph(`Official alert URL: ${record.sourceUrl}`, { size: 8 });
    if (record.pdfUrl) drawParagraph(`Official circular PDF: ${record.pdfUrl}`, { size: 8 });
    if (record.officialVisualMarkers.length) {
      drawParagraph("Markers stated in official alert:", { font: bold, size: 9, gap: 2 });
      for (const marker of record.officialVisualMarkers) {
        drawParagraph(`- ${marker}`, { size: 8, gap: 0 });
      }
    }

    drawParagraph("Observed marketplace listing (unverified):", {
      size: 10,
      font: bold,
      gap: 2,
    });
    drawParagraph(`Platform: ${record.listing.platform}`, { size: 8 });
    drawParagraph(`Listing title: ${record.listing.title}`, { size: 8 });
    drawParagraph(`Seller name as displayed: ${record.listing.sellerNameAsDisplayed}`, {
      size: 8,
    });
    drawParagraph(`Listed price: PKR ${record.listing.listedPricePkr}`, { size: 8 });
    drawParagraph(`Listing URL: ${record.listing.listingUrl}`, { size: 8 });
    drawParagraph(
      `Review tier: ${record.listing.matchTier}; confidence indicator: ${record.listing.confidenceScore}/100; observed: ${record.listing.scrapedAt}${record.listing.simulated ? "; SIMULATED DEMO DATA" : ""}`,
      { size: 8 },
    );
    drawParagraph(
      "Review tier is a screening signal only, not a finding of counterfeit product or misconduct.",
      { size: 8, gap: 10 },
    );
  }

  return pdf.save();
}

export async function GET(request: Request): Promise<Response> {
  const authorizationError = authorizeIngestionRequest(request);
  if (authorizationError) return authorizationError;

  try {
    await connectToDatabase();
    const hits = await MarketplaceHit.find({})
      .sort({ scrapedAt: -1 })
      .limit(500)
      .lean();
    const alertIds = [...new Set(hits.map((hit) => hit.alertId))];
    const alerts = await RegulatoryAlert.find({ _id: { $in: alertIds } }).lean();
    const alertById = new Map(alerts.map((alert) => [String(alert._id), alert]));
    const generatedAt = new Date().toISOString();
    const records: EvidenceRecord[] = hits.flatMap((hit) => {
      const alert = alertById.get(hit.alertId);
      if (!alert) return [];
      return [
        {
          alertNo: alert.alertNo,
          source: alert.source,
          alertType: alert.alertType,
          publishDate: alert.publishDate.toISOString(),
          sourceUrl: alert.sourceUrl,
          pdfUrl: alert.pdfUrl,
          officialVisualMarkers: alert.visualMarkers,
          listing: {
            platform: hit.platform,
            title: hit.listingTitle,
            sellerNameAsDisplayed: hit.sellerName,
            listedPricePkr: hit.listedPricePkr,
            listingUrl: hit.listingUrl,
            matchTier: hit.matchTier,
            confidenceScore: hit.confidenceScore,
            scrapedAt: hit.scrapedAt.toISOString(),
            simulated: hit.simulated ?? false,
            evidenceSnapshot: hit.evidenceSnapshot,
          },
        },
      ];
    });
    const evidencePack = {
      title: "DRAP Field-Force & Platform Trust-and-Safety Evidence Pack",
      generatedAt,
      notice:
        "Screening evidence only. Similarity and price signals are not proof of counterfeit product, a regulatory violation, or seller intent. Verify directly with official sources before taking action.",
      records,
    };

    if (new URL(request.url).searchParams.get("format")?.toLowerCase() === "json") {
      return new Response(JSON.stringify(evidencePack, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": 'attachment; filename="drap-evidence-pack.json"',
          "Cache-Control": "no-store",
        },
      });
    }

    const pdfBytes = await createEvidencePdf(records);
    return new Response(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="drap-evidence-pack.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Marketplace evidence pack generation failed:", error);
    return Response.json(
      { error: "Could not generate the marketplace evidence pack." },
      { status: 500 },
    );
  }
}
