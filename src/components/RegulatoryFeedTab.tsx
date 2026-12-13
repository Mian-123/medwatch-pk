"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, ExternalLink, FileText, RefreshCw, ShieldAlert } from "lucide-react";
import type { DashboardAlert, RegulatorySource } from "@/lib/dashboardTypes";

type SourceFilter = "ALL" | RegulatorySource;

interface RegulatoryFeedTabProps {
  refreshToken: number;
  onSyncComplete: () => void;
  onNotice: (message: string, isError?: boolean) => void;
}

const sources: SourceFilter[] = ["ALL", "DRAP", "DTL_PUNJAB", "US_FDA", "UK_MHRA", "SFDA"];
const alertTypeLabels: Record<string, string> = {
  BATCH_RECALL: "Batch recall",
  UNREGISTERED_BANNED: "Unregistered / banned",
  SPURIOUS_FALSIFIED: "Spurious / falsified",
  COLD_CHAIN_ADVISORY: "Cold-chain advisory",
};

export default function RegulatoryFeedTab({
  refreshToken,
  onSyncComplete,
  onNotice,
}: RegulatoryFeedTabProps) {
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [source, setSource] = useState<SourceFilter>("ALL");
  const [syncing, setSyncing] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/alerts", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as {
          alerts?: DashboardAlert[];
          error?: string;
        };
        if (!response.ok) throw new Error(data.error || "Could not load regulatory alerts.");
        if (active) setAlerts(data.alerts ?? []);
      })
      .catch((error: unknown) => {
        if (active) onNotice(error instanceof Error ? error.message : "Could not load regulatory alerts.", true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshToken, onNotice]);

  const filtered = useMemo(
    () => alerts.filter((alert) => source === "ALL" || alert.source === source),
    [alerts, source],
  );

  async function syncDrap() {
    setSyncing(true);
    try {
      const response = await fetch("/api/ingest/sync", { method: "POST" });
      const data = (await response.json()) as {
        error?: string;
        detail?: string;
        created?: number;
        updated?: number;
        discovered?: number;
        simulated?: boolean;
      };
      if (!response.ok) throw new Error(data.detail || data.error || "DRAP sync failed.");
      onNotice(data.simulated
        ? `Olostep unavailable; loaded ${data.discovered ?? 0} clearly simulated demo alerts.`
        : `DRAP sync complete: ${data.created ?? 0} new, ${data.updated ?? 0} updated of ${data.discovered ?? 0} discovered.`);
      onSyncComplete();
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "DRAP sync failed.", true);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
            <ShieldAlert className="h-4 w-4" /> Regulatory intelligence
          </div>
          <h2 className="mt-2 text-xl font-bold text-slate-900">Live regulatory feed</h2>
          <p className="mt-1 text-sm text-slate-500">Official alerts collected from regulatory sources</p>
        </div>
        <button
          onClick={syncDrap}
          disabled={syncing}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          type="button"
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          {syncing ? "Syncing..." : "Sync Live DRAP (Olostep + Gemini)"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {sources.map((item) => (
          <button
            key={item}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              source === item ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
            }`}
            onClick={() => setSource(item)}
            type="button"
          >
            {item === "ALL" ? "All sources" : item.replace("_", " ")}
          </button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="px-6 py-16 text-center text-sm font-medium text-slate-500">Loading regulatory alerts...</div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Activity className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">No alerts to show</p>
            <p className="mt-1 text-xs text-slate-500">Seed demo data or sync the DRAP feed to populate this view.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((alert) => (
              <article key={alert._id} className="grid gap-3 p-4 md:grid-cols-[1fr_auto] md:items-center md:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold tracking-wide text-slate-700">{alert.source}</span>
                    {alert.simulated && <span className="rounded-md bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">SIMULATED</span>}
                    <span className="rounded-md bg-rose-50 px-2 py-1 text-[10px] font-bold text-rose-700">{alertTypeLabels[alert.alertType] ?? alert.alertType}</span>
                    <span className="text-xs text-slate-400">{new Date(alert.publishDate).toLocaleDateString()}</span>
                  </div>
                  <h3 className="mt-2 truncate text-sm font-bold text-slate-900">{alert.brandName} <span className="font-medium text-slate-500">· {alert.dosageStrength}</span></h3>
                  <p className="mt-1 text-xs text-slate-600">{alert.genericSalt} · {alert.manufacturer}</p>
                  <p className="mt-1 text-xs text-slate-500">Alert {alert.alertNo} · {alert.batchNumbers.length ? `Batch ${alert.batchNumbers.join(", ")}` : "All batches / blanket notice"}</p>
                </div>
                <div className="flex gap-2">
                  {alert.pdfUrl && (
                    <a className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={alert.pdfUrl} rel="noreferrer" target="_blank">
                      <FileText className="h-3.5 w-3.5" /> Circular PDF
                    </a>
                  )}
                  <a className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" href={alert.sourceUrl} rel="noreferrer" target="_blank">
                    Official source <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
