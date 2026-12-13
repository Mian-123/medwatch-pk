"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, LoaderCircle, ShieldAlert, ShieldCheck } from "lucide-react";

interface AcknowledgeQuarantineFormProps {
  quarantineId: string;
}

export default function AcknowledgeQuarantineForm({
  quarantineId,
}: AcknowledgeQuarantineFormProps) {
  const [name, setName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [acknowledgedAt, setAcknowledgedAt] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!confirmed) {
      setError("Please confirm the physical stock has been isolated.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`/api/quarantine/${encodeURIComponent(quarantineId)}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledgedBy: name }),
      });
      const data = (await response.json()) as {
        error?: string;
        acknowledgedAt?: string;
      };
      if (!response.ok) throw new Error(data.error || "Acknowledgment could not be saved.");
      setAcknowledgedAt(data.acknowledgedAt ?? new Date().toISOString());
      setComplete(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Acknowledgment could not be saved.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-8">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
        <div className="bg-emerald-800 px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15"><ShieldCheck className="h-5 w-5" /></span>
            <div><p className="text-sm font-extrabold">MedWatch PK</p><p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100">Counter staff acknowledgment</p></div>
          </div>
        </div>
        <div className="p-6 sm:p-8">
          {complete ? (
            <div className="text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-7 w-7" /></span>
              <h1 className="mt-4 text-xl font-extrabold text-slate-900">Quarantine acknowledged</h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">Thank you, {name}. The counter check has been recorded at {new Date(acknowledgedAt).toLocaleString()}.</p>
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-xs leading-5 text-amber-900"><strong>Identity note:</strong> Your name is recorded as entered and has not been independently verified.</div>
              <Link className="mt-6 inline-flex rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800" href="/">Return to MedWatch</Link>
            </div>
          ) : (
            <>
              <div className="flex gap-3 rounded-xl border border-rose-100 bg-rose-50 p-4">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div><p className="text-sm font-bold text-rose-900">Quarantine check required</p><p className="mt-1 text-xs leading-5 text-rose-800">Confirm this item has been physically removed from saleable stock and placed in the designated quarantine area.</p></div>
              </div>
              <p className="mt-5 text-xs text-slate-500">Quarantine record <span className="font-mono text-slate-700">{quarantineId}</span></p>
              <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-700">Your name</span>
                  <input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required autoComplete="name" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" placeholder="Enter your name" />
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3.5">
                  <input checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-700" />
                  <span className="text-xs leading-5 text-slate-700">I confirm that the identified batch has been checked at the counter and physically isolated from stock available for dispensing.</span>
                </label>
                {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
                <button disabled={submitting || !name.trim()} type="submit" className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50">
                  {submitting && <LoaderCircle className="h-4 w-4 animate-spin" />}
                  {submitting ? "Recording..." : "Confirm physical quarantine"}
                </button>
              </form>
              <p className="mt-4 text-center text-[10px] leading-4 text-slate-400">This acknowledgment records the submitted name and timestamp. It is not proof of identity or a regulatory certification.</p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
