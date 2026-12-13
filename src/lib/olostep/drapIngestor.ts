import { createHash } from "node:crypto";
import { PDFParse } from "pdf-parse";
import { connectToDatabase } from "@/lib/mongodb";
import { normalizeBatch } from "@/lib/normalize";
import {
  ManufacturerRiskScore,
  RegulatoryAlert,
} from "@/models";
import { extractAlertWithGemini } from "@/lib/gemini/extractor";
import { scrapeUrl } from "@/lib/olostep/client";

export const DRAP_RECALL_ALERTS_URL =
  "https://www.dra.gov.pk/category/safety_info/product_recalls/recall_alerts/";

interface AlertCandidate {
  url: string;
  title: string;
  publishDate: Date | null;
  context: string;
}

export interface DrapIngestionSummary {
  discovered: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  riskScoresUpdated: number;
  errors: Array<{ url: string; message: string }>;
  simulated: boolean;
  fallbackReason?: string;
}

function simulationFallbackAllowed(): boolean {
  return (
    process.env.NODE_ENV !== "production" ||
    process.env.MARKETPLACE_SENTINEL_USE_SAMPLE === "true"
  );
}

function isOlostepAvailabilityError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /(?:401|429|rate.?limit|quota|not configured|fetch failed|network|econn(?:reset|refused|timeout)|enotfound|timed? ?out|socket|abort)/i.test(message);
}

async function saveSimulatedDrapAlerts(reason: string): Promise<DrapIngestionSummary> {
  const sampleAlerts = [
    {
      alertNo: "SIM-DRAP-DEMO-2026-001",
      source: "DRAP" as const,
      publishDate: new Date("2026-12-01T00:00:00.000Z"),
      alertType: "BATCH_RECALL" as const,
      brandName: "DemoCef",
      genericSalt: "Cefixime",
      dosageStrength: "200mg",
      manufacturer: "Demo Pakistan Laboratories",
      batchNumbers: ["DPL26101"],
      defectClass: "SUBSTANDARD" as const,
      failureRootCause: "Simulated assay result below the illustrative specification.",
      visualMarkers: ["Demo-only lot code printed beneath the blue carton stripe."],
    },
    {
      alertNo: "SIM-DRAP-DEMO-2026-002",
      source: "DRAP" as const,
      publishDate: new Date("2026-11-18T00:00:00.000Z"),
      alertType: "SPURIOUS_FALSIFIED" as const,
      brandName: "DemoPain",
      genericSalt: "Paracetamol",
      dosageStrength: "500mg",
      manufacturer: "Demo Lahore Pharma",
      batchNumbers: [],
      defectClass: "SPURIOUS" as const,
      failureRootCause: "Simulated market sample differs from an illustrative reference pack.",
      visualMarkers: ["Demo label has a missing registration number and altered seal."],
    },
    {
      alertNo: "SIM-DTL-DEMO-2026-003",
      source: "DTL_PUNJAB" as const,
      publishDate: new Date("2026-10-29T00:00:00.000Z"),
      alertType: "COLD_CHAIN_ADVISORY" as const,
      brandName: "DemoInsulin",
      genericSalt: "Human insulin",
      dosageStrength: "100IU/ml",
      manufacturer: "Demo Punjab Biologics",
      batchNumbers: ["DPB26109"],
      defectClass: "SUBSTANDARD" as const,
      failureRootCause: "Simulated temperature excursion during sample distribution.",
      visualMarkers: ["Illustrative temperature indicator outside the marked range."],
    },
  ];
  const sourceUrl = DRAP_RECALL_ALERTS_URL;
  let created = 0;
  let updated = 0;

  for (const alert of sampleAlerts) {
    const result = await RegulatoryAlert.updateOne(
      { alertNo: alert.alertNo },
      {
        $set: {
          ...alert,
          sourceUrl,
          pdfUrl: null,
          rawText: `[SIMULATED DEMO DATA — NOT AN OFFICIAL NOTICE] Olostep was unavailable (${reason}). This fictional alert exists only to demonstrate the MedWatch PK feed.`,
          simulated: true,
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true, runValidators: true },
    );
    if (result.upsertedCount > 0) created += 1;
    else updated += 1;
  }

  return {
    discovered: sampleAlerts.length,
    created,
    updated,
    skipped: 0,
    failed: 0,
    riskScoresUpdated: 0,
    errors: [],
    simulated: true,
    fallbackReason: reason,
  };
}

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function htmlToText(value: string): string {
  return decodeHtml(
    value
      .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " "),
  ).trim();
}

function parseDate(value: string): Date | null {
  const datePatterns = [
    /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/,
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/i,
    /\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b/i,
  ];

  for (const pattern of datePatterns) {
    const match = pattern.exec(value);
    if (!match) continue;

    let date: Date;
    if (/^20\d{2}$/.test(match[1])) {
      date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    } else {
      date = new Date(match[0]);
    }

    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

function normalizeAlertUrl(rawUrl: string, baseUrl: string): string | null {
  try {
    const url = new URL(decodeHtml(rawUrl), baseUrl);
    if (
      url.protocol !== "https:" ||
      !["dra.gov.pk", "www.dra.gov.pk"].includes(url.hostname.toLowerCase()) ||
      /\.pdf$/i.test(url.pathname) ||
      /\/(category|tag|author|page|wp-content)\//i.test(url.pathname)
    ) {
      return null;
    }

    url.hash = "";
    url.search = "";
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    if (url.pathname === "/") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function extractCandidates(
  html: string,
  links: unknown[] | null | undefined,
  baseUrl: string,
): AlertCandidate[] {
  const candidates = new Map<string, AlertCandidate>();
  const htmlLinks: Array<{ url: string; title: string; context: string }> = [];
  const articleBlocks = [...html.matchAll(/<article\b[\s\S]*?<\/article>/gi)];
  const blocks = articleBlocks.length > 0 ? articleBlocks : [null];

  for (const block of blocks) {
    const content = block?.[0] ?? html;
    for (const match of content.matchAll(
      /<a\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi,
    )) {
      const url = match[1] ?? match[2] ?? match[3] ?? "";
      const title = htmlToText(match[4] ?? "");
      const absoluteUrl = normalizeAlertUrl(url, baseUrl);
      if (!absoluteUrl || title.length < 4) continue;
      const localIndex = match.index ?? 0;
      const context = content.slice(
        Math.max(0, localIndex - 500),
        Math.min(content.length, localIndex + match[0].length + 1500),
      );
      htmlLinks.push({ url: absoluteUrl, title, context });
    }
  }

  for (const link of links ?? []) {
    if (typeof link !== "object" || link === null) continue;
    const record = link as Record<string, unknown>;
    const rawUrl =
      typeof record.url === "string"
        ? record.url
        : typeof record.href === "string"
          ? record.href
          : "";
    const url = normalizeAlertUrl(rawUrl, baseUrl);
    if (!url) continue;
    const title =
      (typeof record.title === "string" && record.title) ||
      (typeof record.text === "string" && record.text) ||
      url;
    htmlLinks.push({ url, title: htmlToText(title), context: "" });
  }

  for (const link of htmlLinks) {
    const path = new URL(link.url).pathname.toLowerCase();
    if (
      !/(alert|recall|safety|product)/i.test(path) &&
      !/(alert|recall|safety|batch|withdraw|medicine|drug)/i.test(link.title)
    ) {
      continue;
    }

    const existing = candidates.get(link.url);
    const context = `${link.title} ${link.context}`;
    const publishDate = parseDate(context);
    candidates.set(link.url, {
      url: link.url,
      title: existing?.title || link.title,
      publishDate: existing?.publishDate ?? publishDate,
      context: existing?.context || link.context,
    });
  }

  return [...candidates.values()];
}

function extractPdfUrl(html: string, pageUrl: string): string | null {
  for (const match of html.matchAll(
    /<a\b[^>]*href\s*=\s*(?:"([^"]+\.pdf(?:\?[^"]*)?)"|'([^']+\.pdf(?:\?[^']*)?)'|([^\s>]+\.pdf(?:\?[^\s>]*)?))[^>]*>/gi,
  )) {
    const rawUrl = match[1] ?? match[2] ?? match[3];
    if (!rawUrl) continue;
    try {
      const url = new URL(decodeHtml(rawUrl), pageUrl);
      if (
        url.protocol === "https:" &&
        ["dra.gov.pk", "www.dra.gov.pk"].includes(url.hostname.toLowerCase()) &&
        url.pathname.startsWith("/wp-content/uploads/") &&
        /\.pdf$/i.test(url.pathname)
      ) {
        return url.toString();
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function extractPdfText(pdfUrl: string): Promise<string> {
  const maxBytes = 20 * 1024 * 1024;
  let url = new URL(pdfUrl);
  let response: Response | undefined;

  for (let redirects = 0; redirects <= 5; redirects += 1) {
    if (
      url.protocol !== "https:" ||
      !["dra.gov.pk", "www.dra.gov.pk"].includes(url.hostname.toLowerCase()) ||
      !url.pathname.startsWith("/wp-content/uploads/") ||
      !/\.pdf$/i.test(url.pathname)
    ) {
      throw new Error("Linked PDF URL is outside the allowed DRAP upload location");
    }

    response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status < 300 || response.status >= 400) break;

    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || redirects === 5) {
      throw new Error("PDF download exceeded the redirect limit");
    }
    url = new URL(location, url);
  }

  if (!response?.ok) {
    throw new Error(`PDF download failed with HTTP ${response?.status ?? "unknown"}`);
  }
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel();
    throw new Error("Linked PDF exceeds the 20 MB ingestion limit");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("PDF download returned an empty response body");
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteLength += value.byteLength;
      if (byteLength > maxBytes) {
        await reader.cancel();
        throw new Error("Linked PDF exceeds the 20 MB ingestion limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") {
    throw new Error("Linked document is not a valid PDF");
  }

  const parser = new PDFParse({ data });
  try {
    const result = await parser.getText();
    return result.text.trim();
  } finally {
    await parser.destroy();
  }
}

function createAlertNo(url: string): string {
  const slug =
    new URL(url).pathname
      .split("/")
      .filter(Boolean)
      .at(-1)
      ?.replace(/[^a-z0-9-]/gi, "")
      .toUpperCase() || "ALERT";
  const suffix = createHash("sha256").update(url).digest("hex").slice(0, 12);
  return `DRAP-${slug.slice(0, 100)}-${suffix}`;
}

export async function recomputeManufacturerRiskScores(
  manufacturers: string[],
): Promise<number> {
  const distinctManufacturers = [...new Set(manufacturers.map((name) => name.trim()).filter(Boolean))];
  if (distinctManufacturers.length === 0) return 0;

  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setFullYear(twelveMonthsAgo.getFullYear() - 1);
  const grouped = await RegulatoryAlert.aggregate<{
    _id: string;
    totalRecalls12m: number;
    substandardCount: number;
    spuriousCount: number;
    lastIncidentDate: Date;
  }>([
    { $match: { manufacturer: { $in: distinctManufacturers } } },
    {
      $group: {
        _id: "$manufacturer",
        totalRecalls12m: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $gte: ["$publishDate", twelveMonthsAgo] },
                  { $eq: ["$alertType", "BATCH_RECALL"] },
                ],
              },
              1,
              0,
            ],
          },
        },
        substandardCount: {
          $sum: {
            $cond: [
              {
                $in: [
                  "$defectClass",
                  ["SUBSTANDARD", "CONTAMINATION", "PACKAGING_DEFECT"],
                ],
              },
              1,
              0,
            ],
          },
        },
        spuriousCount: {
          $sum: { $cond: [{ $eq: ["$defectClass", "SPURIOUS"] }, 1, 0] },
        },
        lastIncidentDate: { $max: "$publishDate" },
      },
    },
  ]);

  await Promise.all(
    grouped.map((score) =>
      ManufacturerRiskScore.updateOne(
        { manufacturerName: score._id },
        {
          $set: {
            manufacturerName: score._id,
            totalRecalls12m: score.totalRecalls12m,
            substandardCount: score.substandardCount,
            spuriousCount: score.spuriousCount,
            reliabilityScore: Math.max(
              0,
              Math.min(
                100,
                100 - (score.substandardCount * 12 + score.spuriousCount * 18),
              ),
            ),
            lastIncidentDate: score.lastIncidentDate,
          },
        },
        { upsert: true },
      ),
    ),
  );

  return grouped.length;
}

export async function ingestDrapAlerts(): Promise<DrapIngestionSummary> {
  await connectToDatabase();

  let listing;
  try {
    listing = await scrapeUrl(DRAP_RECALL_ALERTS_URL, {
      formats: ["html", "markdown", "text"],
    });
  } catch (error) {
    if (simulationFallbackAllowed() && isOlostepAvailabilityError(error)) {
      return saveSimulatedDrapAlerts(
        error instanceof Error ? error.message : "Olostep was unavailable",
      );
    }
    throw error;
  }
  const listingHtml = listing.result.html_content ?? "";
  const candidates = extractCandidates(
    listingHtml,
    listing.result.links_on_page,
    DRAP_RECALL_ALERTS_URL,
  );
  const summary: DrapIngestionSummary = {
    discovered: candidates.length,
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    riskScoresUpdated: 0,
    errors: [],
    simulated: false,
  };
  if (candidates.length === 0 && simulationFallbackAllowed()) {
    return saveSimulatedDrapAlerts("Olostep returned no alert pages to process");
  }
  const affectedManufacturers = new Set<string>();

  for (const candidate of candidates) {
    let page: Awaited<ReturnType<typeof scrapeUrl>>;
    try {
      page = await scrapeUrl(candidate.url, {
        formats: ["html", "markdown", "text"],
      });
    } catch (error) {
      if (simulationFallbackAllowed() && isOlostepAvailabilityError(error)) {
        return saveSimulatedDrapAlerts(
          error instanceof Error ? error.message : "Olostep was unavailable",
        );
      }
      summary.failed += 1;
      summary.errors.push({
        url: candidate.url,
        message: error instanceof Error ? error.message : "Unknown ingestion error",
      });
      continue;
    }

    try {
      const html = page.result.html_content ?? "";
      const pdfUrl = extractPdfUrl(html, candidate.url);
      const pdfText = pdfUrl ? await extractPdfText(pdfUrl) : "";
      const htmlText = html || page.result.text_content || page.result.markdown_content || "";
      const combinedSource = [
        `Alert title: ${candidate.title}`,
        `Source URL: ${candidate.url}`,
        `Listing context: ${htmlToText(candidate.context)}`,
        `Alert page HTML:\n${html.slice(0, 60_000)}`,
        `PDF circular text:\n${pdfText.slice(0, 40_000)}`,
      ].join("\n\n");
      const extracted = await extractAlertWithGemini(combinedSource);
      const publishDate =
        extractPagePublishDate(html) ??
        candidate.publishDate ??
        parseDate(page.result.text_content ?? page.result.markdown_content ?? "");

      if (!publishDate) {
        summary.skipped += 1;
        continue;
      }

      const alertNo = createAlertNo(candidate.url);
      const result = await RegulatoryAlert.updateOne(
        { alertNo },
        {
          $set: {
            alertNo,
            source: "DRAP",
            publishDate,
            ...extracted,
            batchNumbers: extracted.batchNumbers.map(normalizeBatch),
            sourceUrl: candidate.url,
            pdfUrl,
            rawText: `${htmlText}\n\n${pdfText}`.slice(0, 100_000),
          },
          $setOnInsert: { createdAt: new Date() },
        },
        { upsert: true, runValidators: true },
      );

      if (result.upsertedCount > 0) summary.created += 1;
      else summary.updated += 1;
      affectedManufacturers.add(extracted.manufacturer);
    } catch (error) {
      summary.failed += 1;
      summary.errors.push({
        url: candidate.url,
        message: error instanceof Error ? error.message : "Unknown ingestion error",
      });
    }
  }

  summary.riskScoresUpdated = await recomputeManufacturerRiskScores([
    ...affectedManufacturers,
  ]);
  return summary;
}

function extractPagePublishDate(html: string): Date | null {
  const metadataPatterns = [
    /<meta\b[^>]*(?:property|name)\s*=\s*["'](?:article:published_time|datepublished|publishdate|date)["'][^>]*content\s*=\s*["']([^"']+)["']/i,
    /<time\b[^>]*datetime\s*=\s*["']([^"']+)["']/i,
  ];
  for (const pattern of metadataPatterns) {
    const value = pattern.exec(html)?.[1];
    if (value) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }
  return parseDate(htmlToText(html));
}
