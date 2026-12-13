"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileUp,
  LoaderCircle,
  MessageCircle,
  PackageSearch,
  ShieldCheck,
  X,
} from "lucide-react";
import type { DashboardAlert, DashboardSubstitute } from "@/lib/dashboardTypes";

type AuditMode = "STORE_INVENTORY" | "INCOMING_GRN";
type MatchTier = "CONFIRMED" | "PROBABLE" | "POSSIBLE";

interface AuditRow {
  _id?: string;
  storeId: string;
  skuCode: string;
  brandName: string;
  genericSalt: string;
  dosageStrength: string;
  manufacturer: string;
  batchNo: string;
  expiryDate: string;
  quantityInStock: number;
  unitPurchasePricePkr: number;
  unitMrpPkr: number;
  supplierDistributor: string;
  purchaseInvoiceNo: string;
}

interface AuditHit {
  quarantineId?: string;
  row: AuditRow;
  alert: DashboardAlert | null;
  tier: MatchTier;
  reason: string;
  coldChainInspection: boolean;
  nearExpiry: boolean;
  quarantinedQty: number;
  recoverableValuePkr: number;
}

interface AuditResult {
  mode: AuditMode;
  summary: { rowsAudited: number; confirmed: number; probable: number; possible: number; clean: number };
  categorized: { confirmed: AuditHit[]; probable: AuditHit[]; possible: AuditHit[]; clean: AuditRow[] };
  substitutes: Array<{ inventoryId: string; alertNo: string; recommendations: DashboardSubstitute[] }>;
}

interface InventoryAuditTabProps {
  alerts: DashboardAlert[];
  onNotice: (message: string, isError?: boolean) => void;
  sampleAuditToken?: number;
}

const money = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });

function tierLabel(tier: MatchTier) {
  return tier === "CONFIRMED"
    ? { title: "Confirmed batch", style: "bg-rose-50 text-rose-700 ring-rose-200" }
    : tier === "PROBABLE"
      ? { title: "Probable match", style: "bg-orange-50 text-orange-700 ring-orange-200" }
      : { title: "Possible / watch", style: "bg-amber-50 text-amber-700 ring-amber-200" };
}

async function downloadFile(url: string, method: "GET" | "POST", body?: unknown, filename?: string) {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Download failed (${response.status}).`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename || "download.pdf";
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export default function InventoryAuditTab({
  alerts,
  onNotice,
  sampleAuditToken = 0,
}: InventoryAuditTabProps) {
  const [mode, setMode] = useState<AuditMode>("STORE_INVENTORY");
  const [result, setResult] = useState<AuditResult | null>(null);
  const [selected, setSelected] = useState<AuditHit | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [whatsapp, setWhatsapp] = useState<{ message: string; url: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const allHits = useMemo(
    () => result
      ? [...result.categorized.confirmed, ...result.categorized.probable, ...result.categorized.possible]
      : [],
    [result],
  );

  useEffect(() => {
    if (sampleAuditToken === 0) return;
    let active = true;

    fetch("/sample_lahore_pharmacy_stock.csv", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the sample stock CSV.");
        const csv = await response.text();
        if (!active) return;
        setBusy(true);
        const auditResponse = await fetch(`/api/audit/inventory?mode=${mode}`, {
          method: "POST",
          headers: { "Content-Type": "text/csv" },
          body: csv,
        });
        const data = (await auditResponse.json()) as AuditResult & { error?: string };
        if (!auditResponse.ok) throw new Error(data.error || "Inventory audit failed.");
        if (!active) return;
        setResult(data);
        onNotice(`Sample audit complete: ${data.summary.confirmed} confirmed, ${data.summary.probable} probable, ${data.summary.possible} watch items.`);
      })
      .catch((error: unknown) => {
        if (active) onNotice(error instanceof Error ? error.message : "Sample stock audit failed.", true);
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => {
      active = false;
    };
  }, [sampleAuditToken, mode, onNotice]);

  async function auditCsv(csv: string) {
    setBusy(true);
    setSelected(null);
    try {
      const response = await fetch(`/api/audit/inventory?mode=${mode}`, {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: csv,
      });
      const data = (await response.json()) as AuditResult & { error?: string };
      if (!response.ok) throw new Error(data.error || "Inventory audit failed.");
      setResult(data);
      onNotice(`Audit complete: ${data.summary.confirmed} confirmed, ${data.summary.probable} probable, ${data.summary.possible} watch items.`);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Inventory audit failed.", true);
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      onNotice("Upload a CSV file.", true);
      return;
    }
    await auditCsv(await file.text());
  }

  async function loadSample() {
    setBusy(true);
    try {
      const response = await fetch("/sample_lahore_pharmacy_stock.csv", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the sample stock CSV.");
      const csv = await response.text();
      await auditCsv(csv);
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Sample stock could not be loaded.", true);
      setBusy(false);
    }
  }

  async function openWhatsapp(hit: AuditHit) {
    setBusyAction("whatsapp");
    try {
      const match = result?.categorized.confirmed.concat(result.categorized.probable)
        .find((item) => item.row.skuCode === hit.row.skuCode && item.row.batchNo === hit.row.batchNo);
      if (!match) throw new Error("WhatsApp counter alerts are available for confirmed or probable matches.");
      if (!match.quarantineId) throw new Error("Quarantine log reference is missing; rerun the audit before broadcasting.");
      const response = await fetch("/api/alerts/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: match.quarantineId }),
      });
      const data = (await response.json()) as { message?: string; whatsappUrl?: string; error?: string };
      if (!response.ok || !data.message || !data.whatsappUrl) {
        throw new Error(data.error || "Could not create the counter alert.");
      }
      setWhatsapp({ message: data.message, url: data.whatsappUrl });
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Could not create the counter alert.", true);
    } finally {
      setBusyAction("");
    }
  }

  async function downloadDebitNote() {
    if (!selected) return;
    setBusyAction("debit");
    try {
      await downloadFile(
        "/api/documents/debit-note",
        "POST",
        { storeId: selected.row.storeId },
        "supplier-recall-debit-note.pdf",
      );
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Debit note download failed.", true);
    } finally {
      setBusyAction("");
    }
  }

  async function downloadCertificate() {
    setBusyAction("certificate");
    try {
      await downloadFile("/api/documents/inspector-certificate", "GET", undefined, "recall-compliance-certificate.pdf");
    } catch (error) {
      onNotice(error instanceof Error ? error.message : "Certificate download failed.", true);
    } finally {
      setBusyAction("");
    }
  }

  const recommendation = selected?.alert
    ? result?.substitutes.find((item) => item.alertNo === selected.alert?.alertNo)
        ?.recommendations ?? []
    : [];
  const selectedAlert = selected?.alert
    ? alerts.find((alert) => alert._id === selected.alert?._id) ?? selected.alert
    : null;

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-emerald-700">
            <PackageSearch className="h-4 w-4" /> Stock protection
          </div>
          <h2 className="mt-2 text-xl font-bold text-slate-900">Pharmacy inventory & GRN audit</h2>
          <p className="mt-1 text-sm text-slate-500">Screen stock and supplier receipts against regulatory alerts</p>
        </div>
        <button
          disabled={busyAction === "certificate"}
          onClick={downloadCertificate}
          type="button"
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {busyAction === "certificate" ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Inspector audit certificate
        </button>
      </div>

      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5">
        {([
          ["STORE_INVENTORY", "Store Inventory Audit"],
          ["INCOMING_GRN", "Incoming Supplier GRN Check"],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            onClick={() => setMode(value)}
            type="button"
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${mode === value ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex gap-3">
              <span className="rounded-lg bg-emerald-50 p-2.5 text-emerald-700"><FileUp className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-bold text-slate-800">Upload pharmacy stock CSV</p>
                <p className="mt-1 text-xs text-slate-500">Use standard inventory headers · maximum 5 MB</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input ref={fileInput} accept=".csv,text/csv" className="hidden" onChange={(event) => void uploadFile(event.target.files?.[0])} type="file" />
              <button onClick={() => fileInput.current?.click()} disabled={busy} type="button" className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Choose CSV</button>
              <button onClick={loadSample} disabled={busy} type="button" className="rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                {busy ? "Auditing..." : "Load Sample Lahore Pharmacy Stock (50 SKUs)"}
              </button>
            </div>
          </div>
          {busy && <div className="mt-4 flex items-center gap-2 text-xs font-medium text-emerald-700"><LoaderCircle className="h-4 w-4 animate-spin" /> Comparing batches with alert registry...</div>}
        </div>
      </div>

      {result && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(330px,.65fr)]">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Audit findings</h3>
                <p className="mt-0.5 text-xs text-slate-500">{result.summary.rowsAudited} rows · {result.summary.clean} clean</p>
              </div>
              <div className="flex flex-wrap gap-2 text-[10px] font-bold">
                <span className="rounded-md bg-rose-50 px-2 py-1 text-rose-700">{result.summary.confirmed} confirmed</span>
                <span className="rounded-md bg-orange-50 px-2 py-1 text-orange-700">{result.summary.probable} probable</span>
                <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-700">{result.summary.possible} watch</span>
              </div>
            </div>
            {allHits.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-slate-800">No alert matches found</p>
                <p className="mt-1 text-xs text-slate-500">All {result.summary.clean} supplied rows passed this screening run.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[690px] text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-3">Tier</th><th className="px-4 py-3">Product / batch</th><th className="px-4 py-3">Alert / reason</th><th className="px-4 py-3">Qty</th><th className="px-4 py-3">Value</th><th className="px-4 py-3"></th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allHits.map((hit, index) => {
                      const badge = tierLabel(hit.tier);
                      return (
                        <tr key={`${hit.row.skuCode}-${hit.row.batchNo}-${hit.alert?.alertNo ?? "watch"}-${index}`} className={`cursor-pointer hover:bg-slate-50 ${selected === hit ? "bg-emerald-50/60" : ""}`} onClick={() => setSelected(hit)}>
                          <td className="px-4 py-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold ring-1 ring-inset ${badge.style}`}>{badge.title}</span></td>
                          <td className="px-4 py-3"><p className="font-bold text-slate-800">{hit.row.brandName}</p><p className="mt-0.5 text-slate-500">Batch {hit.row.batchNo}</p></td>
                          <td className="max-w-[260px] px-4 py-3"><p className="font-semibold text-slate-700">{hit.alert?.alertNo ?? "Expiry watch"}</p><p className="mt-0.5 truncate text-slate-500">{hit.reason}</p></td>
                          <td className="px-4 py-3 font-medium text-slate-700">{hit.row.quantityInStock}</td>
                          <td className="px-4 py-3 font-medium text-slate-700">PKR {money.format(hit.recoverableValuePkr)}</td>
                          <td className="px-4 py-3 text-right"><ArrowUpRight className="h-4 w-4 text-slate-400" /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <aside className="rounded-xl border border-slate-200 bg-white shadow-sm">
            {selected ? (
              <>
                <div className="flex items-start justify-between border-b border-slate-100 p-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-emerald-700">Resolution drawer</p>
                    <h3 className="mt-1 text-base font-bold text-slate-900">{selected.row.brandName}</h3>
                    <p className="text-xs text-slate-500">Batch {selected.row.batchNo}</p>
                  </div>
                  <button aria-label="Close resolution drawer" onClick={() => setSelected(null)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" type="button"><X className="h-4 w-4" /></button>
                </div>
                <div className="space-y-4 p-4">
                  <div className="rounded-lg bg-slate-50 p-3 text-xs">
                    <p className="font-semibold text-slate-800">{selectedAlert?.alertNo ?? "Near-expiry / inspection watch"}</p>
                    {selectedAlert && <p className="mt-1 text-slate-600">{selectedAlert.source} · {selectedAlert.alertType.replaceAll("_", " ")}</p>}
                    <p className="mt-2 leading-5 text-slate-600">{selected.reason}</p>
                  </div>
                  {selectedAlert?.visualMarkers?.length ? (
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-800"><AlertOctagon className="h-4 w-4 text-rose-600" /> Official visual markers</p>
                      <ul className="space-y-1.5">{selectedAlert.visualMarkers.map((marker) => <li key={marker} className="rounded-md bg-amber-50 px-3 py-2 text-xs leading-4 text-amber-900">{marker}</li>)}</ul>
                    </div>
                  ) : null}
                  {recommendation.length > 0 && (
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-xs font-bold text-emerald-800"><ShieldCheck className="h-4 w-4" /> Safe in-stock bioequivalent substitutes</p>
                      <div className="space-y-2">{recommendation.slice(0, 3).map((item) => <div key={`${item.inventory.skuCode}-${item.inventory.batchNo}`} className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3 text-xs"><div className="flex justify-between gap-2"><span className="font-bold text-slate-800">{item.inventory.brandName}</span><span className="font-semibold text-emerald-800">{item.inventory.quantityInStock} in stock</span></div><p className="mt-1 text-slate-500">{item.inventory.genericSalt} · {item.inventory.dosageStrength} · batch {item.inventory.batchNo}</p><p className="mt-1 text-slate-500">Reliability {item.reliabilityScore}/100 · PKR {money.format(item.marginPkr)} margin</p></div>)}</div>
                    </div>
                  )}
                  <div className="grid gap-2">
                    {(selected.tier === "CONFIRMED" || selected.tier === "PROBABLE") && (
                      <>
                        <button disabled={busyAction !== ""} onClick={downloadDebitNote} type="button" className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"><Download className="h-4 w-4" /> Download Distributor Debit Note PDF</button>
                        <button disabled={busyAction !== ""} onClick={() => void openWhatsapp(selected)} type="button" className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"><MessageCircle className="h-4 w-4" /> WhatsApp Counter Alert</button>
                      </>
                    )}
                    <button disabled={busyAction !== ""} onClick={downloadCertificate} type="button" className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><Download className="h-4 w-4" /> Download Inspector Audit Certificate PDF</button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center p-8 text-center">
                <span className="rounded-xl bg-slate-100 p-3 text-slate-500"><PackageSearch className="h-6 w-6" /></span>
                <p className="mt-3 text-sm font-bold text-slate-800">Select an audit finding</p>
                <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">Review alert evidence, substitute availability, and resolution actions.</p>
              </div>
            )}
          </aside>
        </div>
      )}

      {whatsapp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" role="dialog" aria-modal="true" aria-label="WhatsApp counter alert">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Staff broadcast</p><h3 className="mt-1 text-lg font-bold text-slate-900">Counter alert ready</h3></div>
              <button onClick={() => setWhatsapp(null)} aria-label="Close modal" className="rounded-md p-1 text-slate-400 hover:bg-slate-100" type="button"><X className="h-5 w-5" /></button>
            </div>
            <pre className="mt-4 max-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-5 text-slate-700">{whatsapp.message}</pre>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setWhatsapp(null)} type="button" className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700">Close</button>
              <a href={whatsapp.url} rel="noreferrer" target="_blank" className="inline-flex items-center gap-2 rounded-lg bg-[#167d56] px-4 py-2 text-sm font-bold text-white hover:bg-[#116b49]"><MessageCircle className="h-4 w-4" /> Open WhatsApp</a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
