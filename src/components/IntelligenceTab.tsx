"use client";

import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Box,
  LoaderCircle,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import type { DashboardRadarOpportunity, DashboardRiskScore } from "@/lib/dashboardTypes";

interface IntelligenceTabProps {
  refreshToken: number;
  onNotice: (message: string, isError?: boolean) => void;
}

function scoreColor(score: number) {
  if (score >= 80) return "text-emerald-700 bg-emerald-50";
  if (score >= 60) return "text-amber-700 bg-amber-50";
  return "text-rose-700 bg-rose-50";
}

export default function IntelligenceTab({ refreshToken, onNotice }: IntelligenceTabProps) {
  const [scores, setScores] = useState<DashboardRiskScore[]>([]);
  const [opportunities, setOpportunities] = useState<DashboardRadarOpportunity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const response = await fetch("/api/intelligence/scorecard-and-radar", { cache: "no-store" });
        const data = (await response.json()) as {
          error?: string;
          manufacturerScores?: DashboardRiskScore[];
          shortageRadar?: DashboardRadarOpportunity[];
        };
        if (!response.ok) throw new Error(data.error || "Could not load intelligence data.");
        if (!active) return;
        setScores(data.manufacturerScores ?? []);
        setOpportunities(data.shortageRadar ?? []);
      } catch (error) {
        if (active) onNotice(error instanceof Error ? error.message : "Intelligence unavailable.", true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refreshToken, onNotice]);

  return (
    <section className="space-y-5">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700"><TrendingUp className="h-4 w-4" /> Supply continuity</div>
        <h2 className="mt-2 text-xl font-bold text-slate-900">Manufacturer risk scorecard & shortage radar</h2>
        <p className="mt-1 text-sm text-slate-500">Use alert history and available stock to prioritize safer replenishment decisions</p>
      </div>
      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Loading intelligence...</div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)]">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4"><h3 className="text-sm font-bold text-slate-900">Manufacturer reliability</h3><p className="mt-1 text-xs text-slate-500">Historical quality signal · higher score indicates fewer recorded incidents</p></div>
            {scores.length === 0 ? <p className="px-5 py-12 text-center text-xs text-slate-500">No manufacturer scores found. Seed or ingest alerts to calculate risk.</p> : (
              <div className="divide-y divide-slate-100">
                {scores.map((item) => (
                  <div key={item.manufacturerName} className="flex items-center justify-between gap-4 px-5 py-3.5">
                    <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{item.manufacturerName}</p><p className="mt-1 text-[11px] text-slate-500">{item.totalRecalls12m} recalls · {item.substandardCount} substandard · {item.spuriousCount} spurious</p></div>
                    <div className="flex items-center gap-3">
                      <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:block"><div className={`h-full rounded-full ${item.reliabilityScore >= 80 ? "bg-emerald-500" : item.reliabilityScore >= 60 ? "bg-amber-500" : "bg-rose-500"}`} style={{ width: `${Math.min(100, Math.max(0, item.reliabilityScore))}%` }} /></div>
                      <span className={`min-w-14 rounded-lg px-2.5 py-1.5 text-center text-sm font-bold ${scoreColor(item.reliabilityScore)}`}>{item.reliabilityScore}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div><h3 className="text-sm font-bold text-slate-900">Shortage opportunities</h3><p className="mt-1 text-xs text-slate-500">Recalled stock in inventory creates demand for safe alternatives</p></div>
            {opportunities.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-5 py-12 text-center shadow-sm"><ShieldCheck className="mx-auto h-7 w-7 text-emerald-500" /><p className="mt-2 text-sm font-bold text-slate-800">No affected stock detected</p><p className="mt-1 text-xs text-slate-500">No currently recalled inventory rows were found.</p></div>
            ) : opportunities.map((opportunity) => (
              <article key={opportunity.alertNo} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-md px-2 py-1 text-[10px] font-bold ${opportunity.urgency === "HIGH" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{opportunity.urgency} PRIORITY</span><span className="text-[10px] font-semibold text-slate-500">{opportunity.alertNo}</span></div><h4 className="mt-2 text-sm font-bold text-slate-900">{opportunity.brandName} · {opportunity.dosageStrength}</h4><p className="mt-1 text-xs text-slate-500">{opportunity.genericSalt} · {opportunity.manufacturer}</p></div>
                  <div className="text-right"><p className="text-lg font-bold text-slate-900">{opportunity.affectedStockUnits}</p><p className="text-[10px] text-slate-500">units flagged</p></div>
                </div>
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-800"><Box className="h-3.5 w-3.5" /> Clean substitutes to consider</p>
                  {opportunity.recommendedSubstitutes.length === 0 ? <p className="text-xs text-slate-500">No clean in-stock equivalent identified. Check approved wholesale sources.</p> : (
                    <div className="space-y-2">{opportunity.recommendedSubstitutes.slice(0, 3).map((recommendation) => <div key={`${recommendation.inventory.storeId}-${recommendation.inventory.skuCode}-${recommendation.inventory.batchNo}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50/60 px-3 py-2"><div><p className="text-xs font-bold text-slate-800">{recommendation.inventory.brandName}</p><p className="mt-0.5 text-[10px] text-slate-500">{recommendation.inventory.manufacturer} · {recommendation.inventory.quantityInStock} in stock · {recommendation.inventory.batchNo}</p></div><span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800">{recommendation.reliabilityScore}/100 {recommendation.reliabilityScore >= 80 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}</span></div>)}</div>
                  )}
                  <p className="mt-2 text-[10px] leading-4 text-slate-500">Confirm registration, clinical appropriateness, and supplier availability before ordering.</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
