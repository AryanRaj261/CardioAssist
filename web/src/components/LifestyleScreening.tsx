"use client";

import Link from "next/link";
import { useState } from "react";
import { LifestyleWhatIfSimulator, type LifestyleInputs } from "./LifestyleWhatIfSimulator";
import { ResultAnalytics } from "./ResultAnalytics";
import { RiskGauge } from "./RiskGauge";
import { ShareReportButton } from "./ShareReportButton";
import { ShapChart, type ShapFactor } from "./ShapChart";

interface LifestyleResult {
  urgent: boolean;
  message?: string;
  assessment_id?: string | null;
  probability?: number;
  threshold?: number;
  top_factors?: ShapFactor[];
  shap_units?: string;
  shap_baseline_note?: string;
  model_type?: string;
  model_version?: string;
  notice?: string;
}

export function LifestyleScreening({ cohortRate }: { cohortRate?: number }) {
  const [form, setForm] = useState({
    age_years: "52",
    gender: "2",
    height: "172",
    weight: "76",
    ap_hi: "128",
    ap_lo: "82",
    cholesterol: "1",
    gluc: "1",
    smoke: "0",
    alco: "0",
    active: "1",
    chest_pain_now: false,
    trouble_breathing: false,
  });
  const [result, setResult] = useState<LifestyleResult | null>(null);
  const [submittedInputs, setSubmittedInputs] = useState<LifestyleInputs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const bmiPreview =
    Number(form.height) > 0
      ? Number(form.weight) / Math.pow(Number(form.height) / 100, 2)
      : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const submitted: LifestyleInputs = {
        age_years: Number(form.age_years),
        gender: Number(form.gender),
        height: Number(form.height),
        weight: Number(form.weight),
        ap_hi: Number(form.ap_hi),
        ap_lo: Number(form.ap_lo),
        cholesterol: Number(form.cholesterol),
        gluc: Number(form.gluc),
        smoke: Number(form.smoke),
        alco: Number(form.alco),
        active: Number(form.active),
      };
      const res = await fetch("/api/predict/lifestyle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...submitted,
          chest_pain_now: form.chest_pain_now,
          trouble_breathing: form.trouble_breathing,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Please log in to run and save a 70K lifestyle screening."
            : typeof data.detail === "string"
            ? data.detail
            : "Please check your entered blood pressure and vitals."
        );
        return;
      }
      setSubmittedInputs(submitted);
      setResult(data as LifestyleResult);
    } catch {
      setError("Network error while running 70K screening.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="studio-card animate-fade-up p-6">
        <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-semibold text-rose-900">Immediate Safety Check</p>
          <div className="mt-2 flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.chest_pain_now}
                onChange={(e) => setForm((p) => ({ ...p, chest_pain_now: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              Chest pain or pressure right now
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.trouble_breathing}
                onChange={(e) => setForm((p) => ({ ...p, trouble_breathing: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              Trouble breathing right now
            </label>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Age (years)</span>
            <input type="number" min={18} max={100} required value={form.age_years} onChange={(e) => setForm((p) => ({ ...p, age_years: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Sex</span>
            <select value={form.gender} onChange={(e) => setForm((p) => ({ ...p, gender: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm">
              <option value="1">Female</option>
              <option value="2">Male</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Height (cm)</span>
            <input type="number" min={120} max={230} required value={form.height} onChange={(e) => setForm((p) => ({ ...p, height: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Weight (kg)</span>
            <input type="number" min={30} max={220} step="0.5" required value={form.weight} onChange={(e) => setForm((p) => ({ ...p, weight: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm" />
            <span className="text-[11px] text-[#5E5E61]">Auto BMI: {bmiPreview.toFixed(1)} kg/m²</span>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Systolic BP (mm Hg)</span>
            <input type="number" min={60} max={260} required value={form.ap_hi} onChange={(e) => setForm((p) => ({ ...p, ap_hi: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Diastolic BP (mm Hg)</span>
            <input type="number" min={30} max={180} required value={form.ap_lo} onChange={(e) => setForm((p) => ({ ...p, ap_lo: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm" />
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Cholesterol Level</span>
            <select value={form.cholesterol} onChange={(e) => setForm((p) => ({ ...p, cholesterol: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm">
              <option value="1">1 — Normal</option>
              <option value="2">2 — Above normal</option>
              <option value="3">3 — Well above normal</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Glucose Level</span>
            <select value={form.gluc} onChange={(e) => setForm((p) => ({ ...p, gluc: e.target.value }))} className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm">
              <option value="1">1 — Normal</option>
              <option value="2">2 — Above normal</option>
              <option value="3">3 — Well above normal</option>
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.smoke === "1"} onChange={(e) => setForm((p) => ({ ...p, smoke: e.target.checked ? "1" : "0" }))} className="accent-[#08482D]" />
              Smoker
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.alco === "1"} onChange={(e) => setForm((p) => ({ ...p, alco: e.target.checked ? "1" : "0" }))} className="accent-[#08482D]" />
              Alcohol
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={form.active === "1"} onChange={(e) => setForm((p) => ({ ...p, active: e.target.checked ? "1" : "0" }))} className="accent-[#08482D]" />
              Physically active
            </label>
          </div>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}{" "}
            {error.toLowerCase().includes("log in") && (
              <Link href="/login" className="font-semibold underline">
                Log in &#8594;
              </Link>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn-forest mt-6 rounded-full px-7 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Analyzing 70K model..." : "Run Everyday Vitals Screening (70K)"}
        </button>
      </form>

      {result && result.urgent && (
        <section className="rounded-xl border-2 border-rose-600 bg-rose-50 p-6">
          <h2 className="text-lg font-bold text-rose-900">Seek Emergency Care Immediately</h2>
          <p className="mt-2 text-sm text-rose-950">{result.message}</p>
        </section>
      )}

      {result && !result.urgent && result.probability !== undefined && (
        <section className="studio-card animate-fade-up space-y-6 p-6">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
            {result.notice}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-6">
            <RiskGauge probability={result.probability} threshold={result.threshold ?? 0.5} />
            <div className="space-y-2 text-right text-xs text-[#5E5E61]">
              <p>Model: <strong className="text-[#101410]">{result.model_type}</strong></p>
              <p>Version: <span className="font-mono text-[#08482D]">{result.model_version}</span></p>
              {result.assessment_id && (
                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <a href={`/api/report/${result.assessment_id}`} className="btn-forest rounded-full px-4 py-2 text-xs font-semibold">
                    Download PDF &#8595;
                  </a>
                  <a href={`/api/report/${result.assessment_id}/excel`} className="rounded-full border border-[#08482D]/25 bg-white px-4 py-2 text-xs font-semibold text-[#08482D]">
                    Download Excel &#8595;
                  </a>
                  <ShareReportButton assessmentId={result.assessment_id} />
                </div>
              )}
            </div>
          </div>

          {result.top_factors && result.top_factors.length > 0 && (
            <>
              <div className="border-t border-[#08482D]/12 pt-5">
                <h3 className="text-base font-semibold text-[#101410]">Top 5 Contributing Factors (SHAP)</h3>
                <p className="mb-4 mt-1 text-xs text-[#5E5E61]">{result.shap_baseline_note}</p>
                <ShapChart factors={result.top_factors} units={result.shap_units ?? "log-odds"} />
              </div>
              <ResultAnalytics
                probability={result.probability}
                threshold={result.threshold ?? 0.5}
                factors={result.top_factors}
                cohortPositiveRate={cohortRate}
              />
            </>
          )}
        </section>
      )}

      {result && !result.urgent && result.probability !== undefined && submittedInputs && (
        <LifestyleWhatIfSimulator
          baselineInputs={submittedInputs}
          baselineProbability={result.probability}
          threshold={result.threshold ?? 0.38}
        />
      )}
    </div>
  );
}
