"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BellRing,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Coins,
  FileText,
  LayoutDashboard,
  Pill,
  Radar,
  Shield,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import InventoryAuditTab from "@/components/InventoryAuditTab";
import IntelligenceTab from "@/components/IntelligenceTab";
import KpiStrip from "@/components/KpiStrip";
import MarketplaceSentinelTab from "@/components/MarketplaceSentinelTab";
import RegulatoryFeedTab from "@/components/RegulatoryFeedTab";
import type { DashboardAlert } from "@/lib/dashboardTypes";

type DashboardTab = "overview" | "inventory" | "regulatory" | "marketplace" | "intelligence";

const navigation: Array<{
  id: DashboardTab;
  title: string;
  description: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", title: "Overview", description: "Command landing", icon: LayoutDashboard },
  { id: "inventory", title: "Inventory & GRN", description: "Stock screening", icon: Boxes },
  { id: "regulatory", title: "Regulatory feed", description: "Official alerts", icon: BellRing },
  { id: "marketplace", title: "Marketplace sentinel", description: "Online listings", icon: Radar },
  { id: "intelligence", title: "Risk & shortage radar", description: "Supply intelligence", icon: Building2 },
];

export default function Home() {
  const [tab, setTab] = useState<DashboardTab>("overview");
  const [alerts, setAlerts] = useState<DashboardAlert[]>([]);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [sampleAuditToken, setSampleAuditToken] = useState(0);

  const showNotice = useCallback((message: string, isError = false) => {
    setNotice({ message, error: isError });
    window.setTimeout(() => setNotice(null), 6500);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/alerts", { cache: "no-store" })
      .then(async (response) => {
        const data = (await response.json()) as { alerts?: DashboardAlert[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Could not load regulatory data.");
        if (active) setAlerts(data.alerts ?? []);
      })
      .catch((error: unknown) => {
        if (active) showNotice(error instanceof Error ? error.message : "Could not load dashboard.", true);
      });
    return () => {
      active = false;
    };
  }, [refreshToken, showNotice]);

  const activeNavigation = navigation.find((item) => item.id === tab) ?? navigation[0];
  const openSampleAudit = () => {
    setTab("inventory");
    setSampleAuditToken((token) => token + 1);
  };

  return (
    <div className="min-h-screen bg-[#f5f7f6] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm"><Shield className="h-5 w-5" /></div>
            <div>
              <p className="text-[15px] font-extrabold tracking-tight text-slate-900">MedWatch <span className="text-emerald-700">PK</span></p>
              <p className="hidden text-[10px] font-medium tracking-wide text-slate-500 sm:block">PHARMACY SAFETY OPERATIONS</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-800 sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> System ready</span>
            <a href="/api/documents/inspector-certificate" className="hidden items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 md:inline-flex"><FileText className="h-3.5 w-3.5" /> Compliance</a>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white" title="Lahore pharmacy workspace">LM</div>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="hidden min-h-[calc(100vh-68px)] border-r border-slate-200 bg-white px-3 py-6 lg:block">
          <div className="px-3 pb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspace</div>
          <nav className="space-y-1">
            {navigation.map(({ id, title, description, icon: Icon }) => (
              <button key={id} onClick={() => setTab(id)} type="button" className={`group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${tab === id ? "bg-emerald-50 text-emerald-900" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${tab === id ? "bg-white text-emerald-700 shadow-sm" : "bg-slate-100 text-slate-500 group-hover:text-slate-700"}`}><Icon className="h-4 w-4" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{title}</span><span className="mt-0.5 block truncate text-[10px] text-slate-400">{description}</span></span>
                {tab === id && <ChevronRight className="h-4 w-4 text-emerald-600" />}
              </button>
            ))}
          </nav>
          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700"><ShieldCheck className="h-4 w-4 text-emerald-700" /> Store protected</div>
            <p className="mt-2 text-[10px] leading-4 text-slate-500">Safety actions are logged for your operational review. Confirm official notices before disposition.</p>
          </div>
          <div className="mt-5 px-3 text-[10px] text-slate-400">LAHORE-MAIN-01 · Pakistan</div>
        </aside>

        <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500"><span>Operations</span><ChevronRight className="h-3 w-3" /><span className="font-semibold text-slate-800">{activeNavigation.title}</span></div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-[28px]">Pharmacy safety command center</h1>
              <p className="mt-1 text-sm text-slate-500">Protect patients, isolate recalled stock, and coordinate supplier recovery.</p>
            </div>
            <div className="hidden rounded-xl border border-slate-200 bg-white p-3 text-right sm:block"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Workspace</p><p className="mt-1 text-xs font-bold text-slate-700">Lahore · Pakistan</p></div>
          </div>

          <KpiStrip onNotice={showNotice} onSeedComplete={() => setRefreshToken((value) => value + 1)} />

          <div className="mt-7 border-b border-slate-200 lg:hidden">
            <nav className="-mb-px flex gap-5 overflow-x-auto">
              {navigation.map(({ id, title, icon: Icon }) => (
                <button key={id} onClick={() => setTab(id)} type="button" className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-1 pb-3 text-xs font-bold ${tab === id ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-500"}`}><Icon className="h-4 w-4" />{title}</button>
              ))}
            </nav>
          </div>

          <div className="mt-7">
            {tab === "overview" && (
              <div className="space-y-7">
                <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-800 px-6 py-8 text-white shadow-xl shadow-emerald-950/10 sm:px-9 sm:py-10">
                  <div className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full border border-white/10" />
                  <div className="pointer-events-none absolute -right-4 -top-12 h-52 w-52 rounded-full border border-white/10" />
                  <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(250px,.65fr)] lg:items-center">
                    <div>
                      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-100">
                        <ShieldCheck className="h-3.5 w-3.5" /> Clinical intelligence · Pakistan
                      </div>
                      <h2 className="max-w-3xl text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl xl:text-[42px]">
                        MedWatch PK — Pakistan&apos;s Pharmaceutical Recall Shield &amp; Margin Recovery Engine
                      </h2>
                      <p className="mt-4 max-w-3xl text-sm leading-6 text-emerald-50/85 sm:text-base sm:leading-7">
                        MedWatch PK monitors DRAP and DTL circulars, helps pharmacies prepare for DRAP Act 2012 inspections, recovers supplier credit with automated debit notes, and flags potentially unregistered or spurious online listings for human review.
                      </p>
                      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                        <button onClick={openSampleAudit} type="button" className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-emerald-950 shadow-sm transition hover:bg-emerald-50">
                          <ClipboardCheck className="h-4 w-4" /> Audit Sample Lahore Pharmacy (50 SKUs) <ArrowRight className="h-4 w-4" />
                        </button>
                        <button onClick={() => setTab("marketplace")} type="button" className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-3 text-sm font-bold text-white transition hover:bg-white/15">
                          <Radar className="h-4 w-4" /> Scan Online Marketplaces
                        </button>
                      </div>
                    </div>
                    <div className="hidden rounded-2xl border border-white/15 bg-slate-950/15 p-5 backdrop-blur-sm lg:block">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-100">Safety operations</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-300/15 px-2.5 py-1 text-[10px] font-bold text-emerald-100"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> ACTIVE</span>
                      </div>
                      <div className="mt-5 space-y-3">
                        {[
                          ["Regulatory coverage", "DRAP · DTL Punjab"],
                          ["Inventory screening", "Batch + brand matching"],
                          ["Evidence workflow", "Quarantine · credit · review"],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center gap-3 rounded-xl bg-white/[0.07] p-3">
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                            <div><p className="text-[10px] text-emerald-100/70">{label}</p><p className="mt-0.5 text-xs font-bold text-white">{value}</p></div>
                          </div>
                        ))}
                      </div>
                      <p className="mt-4 text-[10px] leading-4 text-emerald-100/60">Decision support only. Verify official notices and clinical suitability before action.</p>
                    </div>
                  </div>
                </section>

                <section aria-label="MedWatch PK capabilities">
                  <div className="mb-4">
                    <h2 className="text-lg font-extrabold text-slate-900">One workflow. Three pharmacy outcomes.</h2>
                    <p className="mt-1 text-xs text-slate-500">Move from regulatory signal to documented operational response.</p>
                  </div>
                  <div className="grid gap-4 md:grid-cols-3">
                    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><ShieldCheck className="h-5 w-5" /></span>
                      <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.14em] text-emerald-700">01 · Protect your license</p>
                      <h3 className="mt-1.5 text-base font-extrabold text-slate-900">Be ready when inspectors arrive</h3>
                      <p className="mt-2 min-h-[60px] text-xs leading-5 text-slate-600">DRAP/DTL circular and PDF monitoring, WhatsApp counter alerts, and Inspector Compliance Certificates for your operational records.</p>
                      <button onClick={() => setTab("regulatory")} type="button" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-emerald-800 hover:text-emerald-950">Open regulatory feed <ArrowRight className="h-3.5 w-3.5" /></button>
                    </article>
                    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700"><Coins className="h-5 w-5" /></span>
                      <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.14em] text-amber-700">02 · Recover your cash</p>
                      <h3 className="mt-1.5 text-base font-extrabold text-slate-900">Find affected stock. Document the claim.</h3>
                      <p className="mt-2 min-h-[60px] text-xs leading-5 text-slate-600">Screen inventory and incoming GRN invoices by batch, then prepare a one-click distributor debit note for matched stock.</p>
                      <button onClick={() => setTab("inventory")} type="button" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-amber-800 hover:text-amber-950">Open inventory audit <ArrowRight className="h-3.5 w-3.5" /></button>
                    </article>
                    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Pill className="h-5 w-5" /></span>
                      <p className="mt-4 text-[10px] font-extrabold uppercase tracking-[0.14em] text-sky-700">03 · Capture substitute revenue</p>
                      <h3 className="mt-1.5 text-base font-extrabold text-slate-900">Keep trusted alternatives in stock</h3>
                      <p className="mt-2 min-h-[60px] text-xs leading-5 text-slate-600">Match bioequivalent generic alternatives and spot shortage opportunities before wholesale supply tightens.</p>
                      <button onClick={() => setTab("intelligence")} type="button" className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-sky-800 hover:text-sky-950">Open shortage radar <ArrowRight className="h-3.5 w-3.5" /></button>
                    </article>
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
                    <div><div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.15em] text-slate-500"><Workflow className="h-4 w-4 text-emerald-700" /> Operational pipeline</div><h2 className="mt-2 text-lg font-extrabold text-slate-900">From circular to controlled response</h2></div>
                    <p className="text-[10px] text-slate-500">Signals support staff review; decisions stay with your team.</p>
                  </div>
                  <div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-center">
                    {[
                      { number: "1", title: "Olostep + Gemini", description: "DRAP circular & PDF ingestion", icon: FileText },
                      { number: "2", title: "3-tier matching", description: "Batch + fuzzy salt screening", icon: Radar },
                      { number: "3", title: "Documented action", description: "Quarantine · debit note · evidence", icon: ShieldCheck },
                    ].map(({ number, title, description, icon: Icon }, index) => (
                      <div key={number} className="contents">
                        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-4">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 shadow-sm"><Icon className="h-5 w-5" /></span>
                          <div><p className="text-[10px] font-bold text-emerald-700">STEP {number}</p><p className="mt-0.5 text-xs font-extrabold text-slate-900">{title}</p><p className="mt-1 text-[10px] leading-4 text-slate-500">{description}</p></div>
                        </div>
                        {index < 2 && <ArrowRight className="mx-auto hidden h-4 w-4 text-slate-300 md:block" />}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
            {tab === "inventory" && <InventoryAuditTab alerts={alerts} onNotice={showNotice} sampleAuditToken={sampleAuditToken} />}
            {tab === "regulatory" && <RegulatoryFeedTab refreshToken={refreshToken} onSyncComplete={() => setRefreshToken((value) => value + 1)} onNotice={showNotice} />}
            {tab === "marketplace" && <MarketplaceSentinelTab onHitsUpdated={() => setRefreshToken((value) => value + 1)} onNotice={showNotice} />}
            {tab === "intelligence" && <IntelligenceTab refreshToken={refreshToken} onNotice={showNotice} />}
          </div>

          <footer className="mt-10 flex flex-col justify-between gap-2 border-t border-slate-200 py-5 text-[10px] leading-4 text-slate-400 sm:flex-row">
            <span>MedWatch PK · Pharmacy safety operations</span>
            <span>Screening signals support human review; verify regulatory status and clinical suitability.</span>
          </footer>
        </main>
      </div>
      {notice && (
        <div role="status" className={`fixed bottom-5 right-5 z-50 flex max-w-[min(90vw,520px)] items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl ${notice.error ? "bg-rose-700 text-white" : "bg-slate-900 text-white"}`}>
          {notice.error ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />}
          <span>{notice.message}</span>
          <button onClick={() => setNotice(null)} className="ml-1 text-white/70 hover:text-white" type="button" aria-label="Dismiss notification">×</button>
        </div>
      )}
    </div>
  );
}
