"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Database,
  PackageCheck,
  RefreshCw,
  Wallet,
} from "lucide-react";

export interface DashboardMetrics {
  alertsMonitored: number;
  quarantinedBatches: number;
  recoverableCapitalPkr: number;
  marketplaceHits: number;
}

interface KpiStripProps {
  onNotice: (message: string, isError?: boolean) => void;
  onSeedComplete: () => void;
}

const EMPTY_METRICS: DashboardMetrics = {
  alertsMonitored: 0,
  quarantinedBatches: 0,
  recoverableCapitalPkr: 0,
  marketplaceHits: 0,
};

const formatter = new Intl.NumberFormat("en-PK");
const currencyFormatter = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 0,
});

export default function KpiStrip({ onNotice, onSeedComplete }: KpiStripProps) {
  const [metrics, setMetrics] = useState(EMPTY_METRICS);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const data = (await response.json()) as {
        metrics?: DashboardMetrics;
        error?: string;
      };
      if (!response.ok || !data.metrics) {
        throw new Error(data.error || "Could not load live dashboard metrics.");
      }
      setMetrics(data.metrics);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Dashboard metrics unavailable.", true);
    } finally {
      setLoading(false);
    }
  }, [onNotice]);

  useEffect(() => {
    let active = true;
    fetch("/api/dashboard", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as {
          metrics?: DashboardMetrics;
          error?: string;
        };
        if (!response.ok || !data.metrics) {
          throw new Error(data.error || "Could not load live dashboard metrics.");
        }
        if (active) setMetrics(data.metrics);
      })
      .catch((error: unknown) => {
        if (active) onNotice(error instanceof Error ? error.message : "Dashboard metrics unavailable.", true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onNotice]);

  async function seedDemoData() {
    setSeeding(true);
    try {
      const response = await fetch("/api/seed", { method: "POST" });
      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        alerts?: number;
        inventory?: number;
      };
      if (!response.ok) throw new Error(data.error || "Demo seed failed.");
      onNotice(`Demo data seeded: ${data.alerts ?? 0} alerts, ${data.inventory ?? 0} stock rows.`);
      onSeedComplete();
      await refresh();
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Demo seed failed.", true);
    } finally {
      setSeeding(false);
    }
  }

  const cards = [
    {
      label: "2026 Alerts Monitored",
      value: formatter.format(metrics.alertsMonitored),
      icon: Activity,
      color: "bg-sky-50 text-sky-700",
      trend: "Regulatory feed",
    },
    {
      label: "Quarantined Batches",
      value: formatter.format(metrics.quarantinedBatches),
      icon: PackageCheck,
      color: "bg-rose-50 text-rose-700",
      trend: "Active isolation",
    },
    {
      label: "Recoverable Capital",
      value: `PKR ${currencyFormatter.format(metrics.recoverableCapitalPkr)}`,
      icon: Wallet,
      color: "bg-amber-50 text-amber-700",
      trend: "Supplier return value",
    },
    {
      label: "Marketplace Hits",
      value: formatter.format(metrics.marketplaceHits),
      icon: AlertTriangle,
      color: "bg-violet-50 text-violet-700",
      trend: "Listings for review",
    },
  ];

  return (
    <section aria-label="Dashboard summary">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Live operational overview
          </div>
          <p className="mt-1 text-xs text-slate-500">Metrics sourced from your MongoDB workspace</p>
        </div>
        <button
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:text-emerald-800 disabled:opacity-60"
          disabled={seeding}
          onClick={seedDemoData}
          type="button"
        >
          {seeding ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
          {seeding ? "Seeding..." : "Seed Demo Data"}
          {!seeding && <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />}
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon, color, trend }) => (
          <article key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  {loading ? <span className="inline-block h-7 w-24 animate-pulse rounded bg-slate-100" /> : value}
                </p>
              </div>
              <span className={`rounded-lg p-2.5 ${color}`}><Icon className="h-5 w-5" /></span>
            </div>
            <p className="mt-3 text-xs text-slate-500">{trend}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
