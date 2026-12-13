"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  ExternalLink,
  LoaderCircle,
  Radar,
  ScanSearch,
} from "lucide-react";
import type { DashboardMarketplaceHit } from "@/lib/dashboardTypes";

interface MarketplaceSentinelTabProps {
  onNotice: (message: string, isError?: boolean) => void;
  onHitsUpdated: () => void;
}

type ScanHitInput = Partial<DashboardMarketplaceHit> & {
  id?: unknown;
  _id?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeScanHits(data: unknown): DashboardMarketplaceHit[] {
  const payload = isRecord(data) ? data : {};
  const values = Array.isArray(payload.hits)
    ? payload.hits
    : Array.isArray(payload.results)
      ? payload.results
      : Array.isArray(data)
        ? data
        : [];

  return values.filter(isRecord).map((value, index) => {
    const hit = value as ScanHitInput;
    const score = Number(hit.confidenceScore);
    const price = Number(hit.listedPricePkr);
    const tier = hit.matchTier === "CONFIRMED" || hit.matchTier === "PROBABLE"
      ? hit.matchTier
      : "POSSIBLE";
    const scrapedAt =
      typeof hit.scrapedAt === "string" && !Number.isNaN(Date.parse(hit.scrapedAt))
        ? hit.scrapedAt
        : new Date().toISOString();

    return {
      _id: String(hit._id ?? hit.id ?? `scan-hit-${index}`),
      alertId: typeof hit.alertId === "string" ? hit.alertId : "",
      alertNo: typeof hit.alertNo === "string" ? hit.alertNo : "Alert reference unavailable",
      platform: typeof hit.platform === "string" ? hit.platform : "Marketplace",
      listingTitle: typeof hit.listingTitle === "string" ? hit.listingTitle : "Listing details unavailable",
      sellerName: typeof hit.sellerName === "string" ? hit.sellerName : "Seller not identified",
      listedPricePkr: Number.isFinite(price) ? price : 0,
      listingUrl: typeof hit.listingUrl === "string" ? hit.listingUrl : "#",
      matchTier: tier,
      confidenceScore: Number.isFinite(score) ? score : 0,
      evidenceSnapshot: typeof hit.evidenceSnapshot === "string" ? hit.evidenceSnapshot : "",
      scrapedAt,
      simulated: hit.simulated === true,
    };
  });
}

const confidenceStyle = {
  CONFIRMED: "bg-rose-50 text-rose-700 ring-rose-200",
  PROBABLE: "bg-orange-50 text-orange-700 ring-orange-200",
  POSSIBLE: "bg-amber-50 text-amber-700 ring-amber-200",
};

async function downloadEvidencePack(format: "pdf" | "json") {
  const suffix = format === "json" ? "?format=json" : "";
  const response = await fetch(`/api/sentinel/evidence-pack${suffix}`);
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "Evidence pack download failed.");
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = format === "json" ? "drap-evidence-pack.json" : "drap-evidence-pack.pdf";
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function MarketplaceSentinelTab({ onNotice, onHitsUpdated }: MarketplaceSentinelTabProps) {
  const [hits, setHits] = useState<DashboardMarketplaceHit[]>([]);
  const [scanning, setScanning] = useState(false);
  const [downloading, setDownloading] = useState(false);

  async function runScan() {
    setScanning(true);
    try {
      const response = await fetch("/api/sentinel/scan", { method: "POST" });
      const payload: unknown = await response.json();
      const data = isRecord(payload) ? payload : {};
      if (!response.ok) {
        throw new Error(
          (typeof data.detail === "string" && data.detail) ||
          (typeof data.error === "string" && data.error) ||
          "Marketplace scan failed.",
        );
      }
      const mapped = normalizeScanHits(payload);
      const savedCount = typeof data.hitsSaved === "number" ? data.hitsSaved : mapped.length;
      const simulatedCount = typeof data.simulatedHits === "number" ? data.simulatedHits : 0;
      setHits(mapped);
      onNotice(`Scan complete: ${savedCount} listings saved${simulatedCount ? ` (${simulatedCount} simulated demo listings)` : ""}.`);
      onHitsUpdated();
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Marketplace scan failed.", true);
    } finally {
      setScanning(false);
    }
  }

  async function downloadPack() {
    setDownloading(true);
    try {
      await downloadEvidencePack("pdf");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Evidence pack download failed.", true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-violet-700"><Radar className="h-4 w-4" /> Platform surveillance</div>
          <h2 className="mt-2 text-xl font-bold text-slate-900">Marketplace sentinel</h2>
          <p className="mt-1 text-sm text-slate-500">Screen public product listings against high-priority safety alerts</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={downloadPack} disabled={downloading} type="button" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {downloading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download DRAP / Platform Evidence Pack
          </button>
          <button onClick={runScan} disabled={scanning} type="button" className="inline-flex items-center gap-2 rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-violet-800 disabled:opacity-50">
            {scanning ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
            {scanning ? "Scanning..." : "Run Olostep Batch Scan"}
          </button>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {["dawaai.pk", "dvago.pk", "sehat.com.pk", "daraz.pk", "olx.com.pk"].map((site) => (
          <div key={site} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"><span className="h-1.5 w-1.5 rounded-full bg-violet-500" />{site}</div>
        ))}
      </div>
      {hits.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><Radar className="h-6 w-6" /></span>
          <h3 className="mt-4 text-sm font-bold text-slate-900">No scan results in this session</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-slate-500">Run a batch scan to collect public listing observations. Similarity tiers are screening signals and not findings of wrongdoing.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
            <div><h3 className="text-sm font-bold text-slate-900">Online listing observations</h3><p className="mt-1 text-xs text-slate-500">{hits.length} records returned in latest scan</p></div>
            <span className="flex items-center gap-1.5 text-xs text-slate-500"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" /> Review before action</span>
          </div>
          <div className="divide-y divide-slate-100">
            {hits.map((hit) => (
              <article key={hit._id} className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center md:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${confidenceStyle[hit.matchTier]}`}>{hit.matchTier} · {(hit.confidenceScore ?? 0).toLocaleString("en-PK")}%</span>
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">{hit.platform}</span>
                    {hit.simulated && <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-500">SIMULATED</span>}
                  </div>
                  <h3 className="mt-2 truncate text-sm font-bold text-slate-900">{hit.listingTitle}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Alert {hit.alertNo} · Seller as displayed: {hit.sellerName} ·{" "}
                    {typeof hit.listedPricePkr === "number"
                      ? `PKR ${hit.listedPricePkr.toLocaleString("en-PK")}`
                      : "Price unlisted"}
                    {" · "}Observed {hit.scrapedAt ? new Date(hit.scrapedAt).toLocaleString() : "Just now"}
                  </p>
                </div>
                <a href={hit.listingUrl} rel="noreferrer" target="_blank" className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  View listing <ExternalLink className="h-3.5 w-3.5" /><ArrowUpRight className="h-3 w-3 text-slate-400" />
                </a>
              </article>
            ))}
          </div>
        </div>
      )}
      <p className="text-[11px] leading-5 text-slate-500">Listings may change or be unavailable after collection. A match score does not establish product authenticity, legal violation, or seller intent.</p>
    </section>
  );
}
